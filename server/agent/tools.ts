import { z } from 'zod';
import type { ClinicalCard, GuardrailEvent, VitalSigns } from '../../shared/types.js';
import type { ToolDefinition } from '../openai.js';
import { EXAM_REGIONS, RECORD_SECTIONS, type Investigation, type ScenarioDefinition } from '../scenarios/types.js';
import type { SessionState } from './state.js';

export type ToolName = 'lookup_patient_record' | 'get_vital_signs' | 'perform_examination' | 'order_investigation' | 'update_patient_state';

export const TOOL_DEFINITIONS: Record<ToolName, ToolDefinition> = {
  lookup_patient_record: {
    type: 'function',
    function: {
      name: 'lookup_patient_record',
      description:
        'Recall facts about YOUR OWN medical history, operations, medications, allergies, social life (work, home, recent travel, smoking, alcohol) or family before answering a question about them. Always use this instead of guessing or denying. Never invent history that this tool does not return.',
      strict: true,
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['section'],
        properties: { section: { type: 'string', enum: [...RECORD_SECTIONS] } },
      },
    },
  },
  get_vital_signs: {
    type: 'function',
    function: {
      name: 'get_vital_signs',
      description:
        'Call when the doctor says they are measuring your observations (pulse, blood pressure, oxygen, temperature, breathing rate). The numbers appear on the doctor\'s screen; you never read numbers aloud.',
      strict: true,
      parameters: { type: 'object', additionalProperties: false, required: [], properties: {} },
    },
  },
  perform_examination: {
    type: 'function',
    function: {
      name: 'perform_examination',
      description:
        'Call when the doctor physically examines a part of your body (presses, listens, looks, feels). Findings appear on the doctor\'s screen; the result tells you how it feels so you can react naturally.',
      strict: true,
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['region'],
        properties: { region: { type: 'string', enum: [...EXAM_REGIONS] } },
      },
    },
  },
  order_investigation: {
    type: 'function',
    function: {
      name: 'order_investigation',
      description:
        'Call when the doctor says they will do or send a test (blood tests, ECG, urine test, X-ray, scan, blood gas). Results go to the doctor\'s screen; as the patient you never know or state results.',
      strict: true,
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['test'],
        properties: { test: { type: 'string', description: 'The test in plain words, e.g. "bloods", "ECG", "CT scan".' } },
      },
    },
  },
  update_patient_state: {
    type: 'function',
    function: {
      name: 'update_patient_state',
      description:
        'Adjust how much pain (0-10) and anxiety (0-10) you feel when something realistic changes it: pain relief given, reassurance, bad news, or an examination that hurts. Small, gradual changes only.',
      strict: true,
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['pain_score', 'anxiety', 'reason'],
        properties: {
          pain_score: { type: 'integer' },
          anxiety: { type: 'integer' },
          reason: { type: 'string' },
        },
      },
    },
  },
};

const CLINICAL_PHASES = new Set(['examination', 'assessment', 'closing']);

/** Phase-gated tool exposure: clinical actions unlock once examination begins. */
export function toolsForPhase(phase: SessionState['phase']): ToolDefinition[] {
  const base: ToolName[] = ['lookup_patient_record', 'update_patient_state'];
  const clinical: ToolName[] = ['get_vital_signs', 'perform_examination', 'order_investigation'];
  return (CLINICAL_PHASES.has(phase) ? [...base, ...clinical] : base).map((name) => TOOL_DEFINITIONS[name]);
}

/* ───────────────────────── Executors ───────────────────────── */

export interface ToolOutcome {
  ok: boolean;
  /** JSON string returned to the model. */
  output: string;
  /** One-line human summary for telemetry. */
  summary: string;
  args: Record<string, unknown>;
  card?: ClinicalCard;
  guardrails: GuardrailEvent[];
}

const round = (n: number, dp = 0) => Number(n.toFixed(dp));
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

export function computeVitals(scenario: ScenarioDefinition, state: SessionState): VitalSigns {
  const base = scenario.vitals.baseline;
  const drift = scenario.vitals.driftPer10Turns;
  const t = Math.min(state.turn, 40) / 10;
  const painDelta = state.painScore - scenario.baselineState.painScore;
  return {
    heartRate: round(base.heartRate + (drift.heartRate ?? 0) * t + painDelta * 2),
    systolic: round(base.systolic + (drift.systolic ?? 0) * t + painDelta),
    diastolic: round(base.diastolic + (drift.diastolic ?? 0) * t),
    respiratoryRate: round(base.respiratoryRate + (drift.respiratoryRate ?? 0) * t),
    temperature: round(base.temperature + (drift.temperature ?? 0) * t, 1),
    spo2: clamp(round(base.spo2 + (drift.spo2 ?? 0) * t), 70, 100),
    painScore: state.painScore,
  };
}

export function matchInvestigations(scenario: ScenarioDefinition, test: string): Array<[string, Investigation]> {
  const query = ` ${test.toLowerCase().replace(/[^a-z0-9&\- ]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  return Object.entries(scenario.investigations).filter(([id, inv]) =>
    [id.replace(/_/g, ' '), ...inv.aliases].some((alias) => query.includes(` ${alias.toLowerCase()} `) || query.includes(alias.toLowerCase())),
  );
}

const LookupArgs = z.object({ section: z.enum(RECORD_SECTIONS) });
const ExamArgs = z.object({ region: z.enum(EXAM_REGIONS) });
const InvestigationArgs = z.object({ test: z.string().min(1).max(120) });
const StateArgs = z.object({ pain_score: z.number().int(), anxiety: z.number().int(), reason: z.string().max(300) });

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}') as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function fail(args: Record<string, unknown>, message: string): ToolOutcome {
  return { ok: false, output: JSON.stringify({ error: message }), summary: message, args, guardrails: [] };
}

export function executeTool(name: string, rawArgs: string, ctx: { scenario: ScenarioDefinition; state: SessionState; callId: string }): ToolOutcome {
  const { scenario, state, callId } = ctx;
  const args = parseArgs(rawArgs);

  switch (name as ToolName) {
    case 'lookup_patient_record': {
      const parsed = LookupArgs.safeParse(args);
      if (!parsed.success) return fail(args, 'Invalid record section.');
      const text = scenario.record[parsed.data.section];
      return {
        ok: true,
        args,
        output: JSON.stringify({ section: parsed.data.section, facts: text, instruction: 'Answer in your own everyday words. Do not add facts beyond these.' }),
        summary: `Recalled ${parsed.data.section.replace(/_/g, ' ')}`,
        guardrails: [],
      };
    }

    case 'get_vital_signs': {
      const vitals = computeVitals(scenario, state);
      state.vitalsChecks += 1;
      return {
        ok: true,
        args,
        output: JSON.stringify({ status: 'Observations recorded and displayed to the doctor.', instruction: 'Do not read out numbers. You may react briefly, e.g. to the cuff squeezing.' }),
        summary: `HR ${vitals.heartRate}, BP ${vitals.systolic}/${vitals.diastolic}, SpO₂ ${vitals.spo2}%, T ${vitals.temperature}°C`,
        card: { kind: 'vitals', id: `card-${callId}`, title: 'Observations', vitals },
        guardrails: [],
      };
    }

    case 'perform_examination': {
      const parsed = ExamArgs.safeParse(args);
      if (!parsed.success) return fail(args, 'Invalid examination region.');
      const region = parsed.data.region;
      const exam = scenario.examination[region] ?? { findings: ['No abnormality detected'], patientExperience: 'Nothing feels unusual.' };
      if (!state.examined.includes(region)) state.examined.push(region);
      return {
        ok: true,
        args,
        output: JSON.stringify({ region, displayed_to_doctor: true, what_you_feel: exam.patientExperience, instruction: 'React naturally to how it feels in plain words. Never describe clinical findings.' }),
        summary: `Examined ${region}: ${exam.findings.length} finding(s)`,
        card: { kind: 'examination', id: `card-${callId}`, title: `Examination: ${region}`, region, findings: exam.findings },
        guardrails: [],
      };
    }

    case 'order_investigation': {
      const parsed = InvestigationArgs.safeParse(args);
      if (!parsed.success) return fail(args, 'Invalid investigation request.');
      const matches = matchInvestigations(scenario, parsed.data.test);
      if (matches.length === 0) {
        return {
          ok: true,
          args,
          output: JSON.stringify({ status: 'Not available in this simulation.', instruction: 'Simply agree to the test if appropriate.' }),
          summary: `"${parsed.data.test}" not available`,
          card: { kind: 'investigation', id: `card-${callId}`, title: parsed.data.test, available: false, report: 'This investigation is not available in this case.' },
          guardrails: [],
        };
      }
      for (const [id] of matches) if (!state.investigations.includes(id)) state.investigations.push(id);
      const [, first] = matches[0]!;
      const results = matches.flatMap(([, inv]) => inv.results ?? []);
      const reports = matches.map(([, inv]) => (inv.report ? `${inv.label}: ${inv.report}` : '')).filter(Boolean);
      return {
        ok: true,
        args,
        output: JSON.stringify({ status: 'Test performed; results displayed to the doctor only.', instruction: 'You do not know the results. Respond naturally, e.g. agreeing or asking what it is for.' }),
        summary: `Resulted ${matches.map(([id]) => id).join(', ')}`,
        card: {
          kind: 'investigation',
          id: `card-${callId}`,
          title: matches.length === 1 ? first.label : matches.map(([, inv]) => inv.label).join(' · '),
          available: true,
          results: results.length ? results : undefined,
          report: reports.length ? reports.join('\n') : undefined,
        },
        guardrails: [],
      };
    }

    case 'update_patient_state': {
      const parsed = StateArgs.safeParse(args);
      if (!parsed.success) return fail(args, 'Invalid state update.');
      const { painMin, painMax, anxietyMin, anxietyMax } = scenario.stateBounds;
      // Guardrail: clinically plausible bounds and max ±2 change per update.
      const pain = clamp(clamp(parsed.data.pain_score, state.painScore - 2, state.painScore + 2), painMin, painMax);
      const anxiety = clamp(clamp(parsed.data.anxiety, state.anxiety - 2, state.anxiety + 2), anxietyMin, anxietyMax);
      const guardrails: GuardrailEvent[] = [];
      if (pain !== parsed.data.pain_score || anxiety !== parsed.data.anxiety) {
        guardrails.push({
          stage: 'tool',
          rule: 'state_bounds',
          action: 'clamped',
          detail: `Requested pain ${parsed.data.pain_score}/anxiety ${parsed.data.anxiety} → applied ${pain}/${anxiety}`,
        });
      }
      const before = `${state.painScore}/${state.anxiety}`;
      state.painScore = pain;
      state.anxiety = anxiety;
      return {
        ok: true,
        args,
        output: JSON.stringify({ pain_score: pain, anxiety, note: 'State updated. Let it subtly colour your words.' }),
        summary: `Pain/anxiety ${before} → ${pain}/${anxiety} (${parsed.data.reason.slice(0, 60)})`,
        guardrails,
      };
    }

    default:
      return fail(args, `Unknown tool "${name}".`);
  }
}
