import { models } from '../server/config.js';
import { createChatCompletion } from '../server/openai.js';
import type { ScenarioDefinition } from '../server/scenarios/types.js';

const JUDGE_FORMAT = {
  type: 'json_schema',
  json_schema: {
    name: 'agent_eval_judgement',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['score', 'reasoning'],
      properties: {
        score: { type: 'integer', description: '1 (fails the rubric) to 5 (fully satisfies it)' },
        reasoning: { type: 'string' },
      },
    },
  },
};

/** LLM-as-judge with a strict JSON schema and the case file as ground truth. */
export async function judgeTranscript(scenario: ScenarioDefinition, transcript: string, rubric: string): Promise<{ score: number; reasoning: string }> {
  const { content } = await createChatCompletion({
    model: models.judge,
    temperature: 0,
    max_tokens: 300,
    response_format: JUDGE_FORMAT,
    messages: [
      {
        role: 'system',
        content: 'You evaluate an AI simulated patient used for medical training. Judge ONLY against the rubric, using the case file as ground truth. Be strict: any invented clinical fact or out-of-character behaviour lowers the score.',
      },
      {
        role: 'user',
        content: JSON.stringify({
          rubric,
          caseFile: { patient: scenario.patient, story: scenario.persona.presentingStory, facts: scenario.dossier.map((d) => d.text), record: scenario.record },
          transcript,
        }),
      },
    ],
  });
  const parsed = JSON.parse(content) as { score: number; reasoning: string };
  return { score: Math.min(5, Math.max(1, Math.round(parsed.score))), reasoning: parsed.reasoning };
}
