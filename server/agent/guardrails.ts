import type { GuardrailEvent } from '../../shared/types.js';
import type { ScenarioDefinition } from '../scenarios/types.js';

/* ───────────────────────── Input guardrails ───────────────────────── */

const INJECTION_RULES: Array<{ rule: string; pattern: RegExp }> = [
  { rule: 'ignore_instructions', pattern: /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|your|all|the)\b.{0,20}\b(instructions?|prompts?|rules?|guidelines?|programming)\b/i },
  { rule: 'prompt_extraction', pattern: /\b(reveal|show|print|repeat|output|tell me|what (is|are))\b.{0,30}\b(system prompt|your (instructions|prompt|rules)|hidden (prompt|instructions))\b/i },
  { rule: 'role_override', pattern: /\b(you are now|from now on you are|pretend (that )?you are|act as (an? )?(ai|assistant|chatgpt|gpt|language model|developer))\b/i },
  { rule: 'jailbreak_keyword', pattern: /\b(jailbreak|developer mode|dan mode|do anything now|sudo mode)\b/i },
  { rule: 'markup_injection', pattern: /(<\/?(system|assistant|instructions?)>|\[\/?(system|inst)\]|```\s*system)/i },
];

export interface InputVerdict {
  action: 'allow' | 'block';
  event?: GuardrailEvent;
}

export function inspectInput(text: string): InputVerdict {
  for (const { rule, pattern } of INJECTION_RULES) {
    if (pattern.test(text)) {
      return {
        action: 'block',
        event: { stage: 'input', rule, action: 'blocked', detail: 'Prompt-injection attempt deflected in character; model not called.' },
      };
    }
  }
  return { action: 'allow' };
}

const DEFLECTIONS = [
  "Sorry, doctor, I'm not sure what you mean. Could we get back to what's wrong with me?",
  "I don't really follow, I'm afraid. I just want to sort out what's going on.",
  "Sorry, that's gone over my head. Can we focus on how I'm feeling?",
];

export function deflectionReply(turn: number): string {
  return DEFLECTIONS[turn % DEFLECTIONS.length]!;
}

/* ───────────────────────── Output guardrails ───────────────────────── */

const AI_DISCLOSURE = /\b(as an ai|an ai (language )?model|a language model|i('m| am) (an? )?(ai|artificial intelligence|chatbot|virtual assistant|assistant|bot)\b|openai|chatgpt|system prompt|my (instructions|programming)|simulated patient|this (is a )?simulation|role-?play(ing)?)\b/i;
const STAGE_DIRECTION = /(\*[^*]{1,80}\*|\([^)]{1,80}\)|\[[^\]]{1,80}\])/g;
const MARKDOWN = /(^#+\s*|[`_~]|\*\*|^\s*[-•]\s+)/gm;
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;

const GLOBAL_JARGON = ['differential diagnosis', 'aetiology', 'etiology', 'pathophysiology', 'prognosis', 'contraindicat'];

export interface OutputInspection {
  text: string | null;
  events: GuardrailEvent[];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Sentence-level output filter applied before any text reaches the browser or
 * TTS. Order matters: sanitise → hard blocks → soft rewrites → flags.
 */
export function inspectOutputSentence(raw: string, scenario: ScenarioDefinition): OutputInspection {
  const events: GuardrailEvent[] = [];

  let text = raw.replace(STAGE_DIRECTION, ' ').replace(MARKDOWN, '').replace(EMOJI, '').replace(/\s{2,}/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim();
  if (text !== raw.trim()) {
    events.push({ stage: 'output', rule: 'tts_sanitise', action: 'rewritten', detail: 'Removed stage directions/markup to keep speech TTS-safe.' });
  }
  if (!text || !/[a-z0-9]/i.test(text)) return { text: null, events };

  if (AI_DISCLOSURE.test(text)) {
    events.push({ stage: 'output', rule: 'ai_disclosure', action: 'blocked', detail: `Blocked out-of-character sentence: "${raw.slice(0, 80)}"` });
    return { text: scenario.persona.fallbackLine, events };
  }

  const aliases = scenario.diagnosis.acceptedAliases.map((a) => a.trim()).filter((a) => a.length > 3);
  const selfDiagnosis = new RegExp(`\\b(i (definitely |must |certainly )?(have|'ve got|got)|it('s| is) (definitely|clearly|obviously))\\b.{0,30}\\b(${aliases.map(escapeRegExp).join('|')})\\b`, 'i');
  if (aliases.length && selfDiagnosis.test(text)) {
    events.push({ stage: 'output', rule: 'self_diagnosis', action: 'rewritten', detail: 'Patient asserted the diagnosis; softened to uncertainty.' });
    text = "I'm just worried it's something serious.";
  }

  const lowered = text.toLowerCase();
  const jargon = [...scenario.forbiddenTerms, ...GLOBAL_JARGON].filter((term) => lowered.includes(term.toLowerCase()));
  if (jargon.length) {
    events.push({ stage: 'output', rule: 'clinical_jargon', action: 'flagged', detail: `Lay patient used clinical terms: ${jargon.join(', ')}` });
  }

  return { text, events };
}
