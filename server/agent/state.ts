import { CONSULTATION_PHASES, type ConsultationPhase, type CoverageView, type PatientStateView } from '../../shared/types.js';
import type { RubricItem, ScenarioDefinition } from '../scenarios/types.js';

/**
 * Server-authoritative consultation state. Travels between stateless function
 * invocations inside an HMAC-signed token (see session.ts).
 */
export interface SessionState {
  v: 1;
  scenarioId: string;
  sessionId: string;
  phase: ConsultationPhase;
  painScore: number;
  anxiety: number;
  turn: number;
  coveredHistory: string[];
  coveredRedFlags: string[];
  examined: string[];
  investigations: string[];
  vitalsChecks: number;
  guardrailViolations: number;
  startedAt: number;
}

export function createInitialState(scenario: ScenarioDefinition, sessionId: string): SessionState {
  return {
    v: 1,
    scenarioId: scenario.id,
    sessionId,
    phase: 'greeting',
    painScore: scenario.baselineState.painScore,
    anxiety: scenario.baselineState.anxiety,
    turn: 0,
    coveredHistory: [],
    coveredRedFlags: [],
    examined: [],
    investigations: [],
    vitalsChecks: 0,
    guardrailViolations: 0,
    startedAt: Date.now(),
  };
}

/* ───────────────────────── Intent classification ───────────────────────── */

export type Intent = 'greeting' | 'history' | 'examination' | 'vitals' | 'investigation' | 'assessment' | 'closing';

const INTENT_PATTERNS: Record<Intent, RegExp[]> = {
  greeting: [/\b(hello|hi|hiya|good (morning|afternoon|evening)|my name is|i'?m (dr|doctor)|nice to meet)\b/i],
  examination: [
    /\b(examine|examination|have a (quick )?(look|feel)|press(ing)? (on|here|your)|listen to your (chest|heart|lungs)|palpat|lie (back|down|flat)|feel your (tummy|abdomen|stomach|belly|pulse|legs?|calf|chest))\b/i,
  ],
  vitals: [
    /\b(obs|observations|vital signs?|vitals|sats|saturations)\b/i,
    /\b(check|measure|take|do|get|record|look at)\b.{0,30}\b(blood pressure|heart rate|pulse|oxygen|temperature|breathing rate)\b/i,
  ],
  investigation: [
    /\b(blood tests?|bloods|ecg|ekg|x-?ray|cxr|ct|ctpa|scan|ultrasound|urine (test|sample|dip)|dipstick|troponin|d-?dimer|blood gas|abg|doppler|group and save)\b/i,
  ],
  assessment: [
    /\b(i think (you|this|it|that)|it (sounds|looks) like|most likely|the diagnosis|what('s| is) (probably|likely) (going on|happening)|(our|the) plan|admit you|refer you|surgeons?|operation to|antibiotics|treatment (is|will)|we('ll| will) (need|want|give|start))\b/i,
  ],
  closing: [
    /\b(any (other )?questions( for me)?|anything else (you('d| would) like|i can)|thank(s| you) (for (your time|talking|letting|chatting)|very much)|take care|we('ll| will) be back)\b/i,
  ],
  history: [
    /\?/,
    /\b(when|where|what|how|why|which|do you|have you|are you|did you|is (it|there)|does (it|anything)|can you (tell|describe)|tell me)\b/i,
  ],
};

export function classifyIntents(utterance: string): Set<Intent> {
  const intents = new Set<Intent>();
  for (const [intent, patterns] of Object.entries(INTENT_PATTERNS) as Array<[Intent, RegExp[]]>) {
    if (patterns.some((p) => p.test(utterance))) intents.add(intent);
  }
  return intents;
}

/* ───────────────────────── Phase state machine ───────────────────────── */

const rank = (phase: ConsultationPhase) => CONSULTATION_PHASES.indexOf(phase);
const maxPhase = (a: ConsultationPhase, b: ConsultationPhase) => (rank(a) >= rank(b) ? a : b);

/**
 * Forward-only finite state machine:
 * greeting → history → examination → assessment → closing.
 * Doctors may skip ahead (e.g. straight to examination) but never move the
 * consultation backwards, which keeps tool gating and scoring predictable.
 */
export function nextPhase(current: ConsultationPhase, intents: Set<Intent>): { phase: ConsultationPhase; reason: Intent } | null {
  let target = current;
  let reason: Intent | null = null;

  if (intents.has('closing') && rank(current) >= rank('history')) {
    target = 'closing';
    reason = 'closing';
  } else if (intents.has('assessment')) {
    target = maxPhase(current, 'assessment');
    reason = 'assessment';
  } else if (intents.has('examination') || intents.has('vitals') || intents.has('investigation')) {
    target = maxPhase(current, 'examination');
    reason = intents.has('examination') ? 'examination' : intents.has('vitals') ? 'vitals' : 'investigation';
  } else if (intents.has('history')) {
    target = maxPhase(current, 'history');
    reason = 'history';
  }

  return target !== current && reason ? { phase: target, reason } : null;
}

/* ───────────────────────── Rubric coverage ───────────────────────── */

const compiled = new Map<string, RegExp[]>();
function patternsFor(item: RubricItem): RegExp[] {
  let regs = compiled.get(item.id + item.patterns.join('|'));
  if (!regs) {
    regs = item.patterns.map((p) => new RegExp(p, 'i'));
    compiled.set(item.id + item.patterns.join('|'), regs);
  }
  return regs;
}

export function matchRubric(items: RubricItem[], utterance: string): string[] {
  return items.filter((item) => patternsFor(item).some((r) => r.test(utterance))).map((i) => i.id);
}

export function applyCoverage(state: SessionState, scenario: ScenarioDefinition, utterance: string): void {
  for (const id of matchRubric(scenario.rubric.history, utterance)) {
    if (!state.coveredHistory.includes(id)) state.coveredHistory.push(id);
  }
  for (const id of matchRubric(scenario.rubric.redFlags, utterance)) {
    if (!state.coveredRedFlags.includes(id)) state.coveredRedFlags.push(id);
  }
}

function coverage(items: RubricItem[], covered: string[]): CoverageView {
  const view = items.map((i) => ({ id: i.id, label: i.label, covered: covered.includes(i.id) }));
  return { covered: view.filter((i) => i.covered).length, total: view.length, items: view };
}

export function toStateView(state: SessionState, scenario: ScenarioDefinition): PatientStateView {
  return {
    phase: state.phase,
    painScore: state.painScore,
    anxiety: state.anxiety,
    turn: state.turn,
    history: coverage(scenario.rubric.history, state.coveredHistory),
    redFlags: coverage(scenario.rubric.redFlags, state.coveredRedFlags),
    examined: state.examined,
    investigations: state.investigations,
  };
}
