import type { ChatMessage, DebriefDomain, DebriefDomainId, DebriefReport } from '../shared/types.js';
import { toStateView, type SessionState } from './agent/state.js';
import { models } from './config.js';
import type { Logger } from './logger.js';
import { createChatCompletion } from './openai.js';
import { retrieveGuidelines } from './rag/guidelines.js';
import type { ScenarioDefinition } from './scenarios/types.js';

const DOMAIN_LABELS: Record<DebriefDomainId, string> = {
  data_gathering: 'Data gathering',
  clinical_reasoning: 'Clinical reasoning',
  communication: 'Communication & empathy',
  patient_safety: 'Patient safety',
};

const JUDGE_SCHEMA = {
  type: 'json_schema',
  json_schema: {
    name: 'osce_debrief',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['domains', 'strengths', 'improvements', 'summary'],
      properties: {
        domains: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['id', 'score', 'evidence'],
            properties: {
              id: { type: 'string', enum: Object.keys(DOMAIN_LABELS) },
              score: { type: 'integer', description: '1 (poor) to 5 (excellent)' },
              evidence: { type: 'string', description: 'One sentence citing what the candidate actually said or missed.' },
            },
          },
        },
        strengths: { type: 'array', items: { type: 'string' } },
        improvements: { type: 'array', items: { type: 'string' } },
        summary: { type: 'string' },
      },
    },
  },
} as const;

export function normalise(text: string): string {
  return ` ${text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
}

export function isDiagnosisCorrect(scenario: ScenarioDefinition, submitted: string): boolean {
  const haystack = normalise(submitted);
  return scenario.diagnosis.acceptedAliases.some((alias) => {
    const trimmed = alias.trim().toLowerCase();
    if (/[()|\\]/.test(trimmed)) return new RegExp(trimmed, 'i').test(haystack);
    return haystack.includes(normalise(trimmed));
  });
}

function transcriptOf(messages: ChatMessage[], maxChars = 14_000): string {
  const lines = messages.map((m) => `${m.role === 'user' ? 'Doctor' : 'Patient'}: ${m.content}`);
  let text = lines.join('\n');
  if (text.length > maxChars) text = `[earlier conversation truncated]\n${text.slice(-maxChars)}`;
  return text;
}

function gradeFor(score: number): DebriefReport['grade'] {
  if (score >= 80) return 'Excellent';
  if (score >= 60) return 'Pass';
  if (score >= 45) return 'Borderline';
  return 'Fail';
}

/**
 * OSCE-style debrief = deterministic rubric evidence (coverage, red flags,
 * diagnosis) + LLM-as-judge narrative scoring with a strict JSON schema.
 * If the judge fails, a fully deterministic report is still returned.
 */
export async function generateDebrief(args: {
  scenario: ScenarioDefinition;
  state: SessionState;
  messages: ChatMessage[];
  diagnosis: string;
  plan: string;
  log?: Logger;
  signal?: AbortSignal;
}): Promise<DebriefReport> {
  const { scenario, state, messages, diagnosis, plan, log } = args;
  const view = toStateView(state, scenario);
  const correct = isDiagnosisCorrect(scenario, diagnosis);
  const historyRatio = view.history.total ? view.history.covered / view.history.total : 0;
  const redFlagRatio = view.redFlags.total ? view.redFlags.covered / view.redFlags.total : 0;

  const deterministicDomains: DebriefDomain[] = [
    { id: 'data_gathering', label: DOMAIN_LABELS.data_gathering, score: Math.max(1, Math.round(1 + historyRatio * 4)), evidence: `Covered ${view.history.covered}/${view.history.total} history items.` },
    { id: 'clinical_reasoning', label: DOMAIN_LABELS.clinical_reasoning, score: correct ? 4 : 2, evidence: correct ? 'Working diagnosis matches the case.' : `Expected ${scenario.diagnosis.primary}.` },
    { id: 'communication', label: DOMAIN_LABELS.communication, score: view.history.items.some((i) => ['concerns', 'ideas', 'expectations'].includes(i.id) && i.covered) ? 4 : 2, evidence: 'Based on exploration of ideas, concerns and expectations.' },
    { id: 'patient_safety', label: DOMAIN_LABELS.patient_safety, score: Math.max(1, Math.round(1 + redFlagRatio * 4)), evidence: `Screened ${view.redFlags.covered}/${view.redFlags.total} red flags.` },
  ];

  let domains = deterministicDomains;
  let strengths: string[] = [];
  let improvements = view.redFlags.items.filter((i) => !i.covered).map((i) => `Red flag not explored: ${i.label.toLowerCase()}.`);
  let summary = `You covered ${view.history.covered} of ${view.history.total} history items and ${view.redFlags.covered} of ${view.redFlags.total} red flags.`;
  let generatedBy: DebriefReport['generatedBy'] = 'deterministic';

  if (messages.some((m) => m.role === 'user') && process.env.OPENAI_API_KEY) {
    try {
      const { content } = await createChatCompletion(
        {
          model: models.judge,
          temperature: 0.2,
          max_tokens: 900,
          response_format: JUDGE_SCHEMA as unknown as Record<string, unknown>,
          messages: [
            {
              role: 'system',
              content:
                'You are a senior UK OSCE examiner. Score the candidate doctor strictly but fairly using the case information, the deterministic rubric evidence and the transcript. Cite concrete evidence. Use British English. Return exactly one entry per domain: data_gathering, clinical_reasoning, communication, patient_safety.',
            },
            {
              role: 'user',
              content: JSON.stringify({
                case: { title: scenario.title, patient: scenario.patient, diagnosis: scenario.diagnosis.primary, keyFindings: scenario.diagnosis.keyFindings, expectedManagement: scenario.diagnosis.managementSummary },
                clinicalGuidelines: retrieveGuidelines(scenario.id, `${diagnosis} ${plan}`, 3).map((g) => ({ source: g.section, guidance: g.text })),
                rubricEvidence: {
                  historyCovered: view.history.items.filter((i) => i.covered).map((i) => i.label),
                  historyMissed: view.history.items.filter((i) => !i.covered).map((i) => i.label),
                  redFlagsCovered: view.redFlags.items.filter((i) => i.covered).map((i) => i.label),
                  redFlagsMissed: view.redFlags.items.filter((i) => !i.covered).map((i) => i.label),
                  examined: state.examined,
                  investigations: state.investigations,
                },
                candidate: { workingDiagnosis: diagnosis || '(none given)', diagnosisCorrect: correct, plan: plan || '(none given)' },
                transcript: transcriptOf(messages),
              }),
            },
          ],
        },
        args.signal,
      );

      const parsed = JSON.parse(content) as { domains: Array<{ id: DebriefDomainId; score: number; evidence: string }>; strengths: string[]; improvements: string[]; summary: string };
      const byId = new Map(parsed.domains.map((d) => [d.id, d]));
      domains = deterministicDomains.map((fallback) => {
        const judged = byId.get(fallback.id);
        return judged ? { id: fallback.id, label: fallback.label, score: Math.min(5, Math.max(1, Math.round(judged.score))), evidence: judged.evidence } : fallback;
      });
      strengths = parsed.strengths.slice(0, 5);
      improvements = parsed.improvements.slice(0, 6);
      summary = parsed.summary;
      generatedBy = 'llm';
    } catch (error) {
      log?.warn('debrief.judge_failed', { error: error instanceof Error ? error.message : String(error) });
    }
  }

  const domainAverage = domains.reduce((sum, d) => sum + d.score, 0) / domains.length; // 1..5
  const overall = Math.round(historyRatio * 30 + redFlagRatio * 20 + (correct ? 20 : 0) + ((domainAverage - 1) / 4) * 30);

  return {
    scenarioId: scenario.id,
    overallScore: overall,
    grade: gradeFor(overall),
    domains,
    history: view.history,
    redFlags: view.redFlags,
    diagnosis: { submitted: diagnosis, correct, expected: scenario.diagnosis.primary, differentials: scenario.diagnosis.differentials },
    strengths,
    improvements,
    summary,
    modelAnswer: scenario.diagnosis.managementSummary,
    keyFindings: scenario.diagnosis.keyFindings,
    generatedBy,
    turns: state.turn,
  };
}
