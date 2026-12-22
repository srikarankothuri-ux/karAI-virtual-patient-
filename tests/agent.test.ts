import { describe, expect, it } from 'vitest';
import { applyCoverage, classifyIntents, createInitialState, nextPhase, toStateView } from '../server/agent/state';
import { computeVitals, executeTool, matchInvestigations, toolsForPhase } from '../server/agent/tools';
import { listScenarios, requireScenario } from '../server/scenarios';

const scenario = requireScenario('acute-appendicitis');

describe('consultation state machine', () => {
  it('classifies clinical intents', () => {
    expect(classifyIntents("Hello, I'm Dr Patel")).toContain('greeting');
    expect(classifyIntents("I'd like to examine your tummy")).toContain('examination');
    expect(classifyIntents("I'm going to check your blood pressure")).toContain('vitals');
    expect(classifyIntents("We'll send some bloods and an ECG")).toContain('investigation');
    expect(classifyIntents('I think this is your appendix')).toContain('assessment');
  });

  it('does not treat a history question about temperature as taking vitals', () => {
    expect(classifyIntents('Have you had a temperature?')).not.toContain('vitals');
  });

  it('moves forward only', () => {
    expect(nextPhase('greeting', new Set(['history']))?.phase).toBe('history');
    expect(nextPhase('history', new Set(['examination']))?.phase).toBe('examination');
    expect(nextPhase('examination', new Set(['history']))).toBeNull();
    expect(nextPhase('greeting', new Set(['closing']))).toBeNull();
    expect(nextPhase('assessment', new Set(['closing']))?.phase).toBe('closing');
  });

  it('tracks rubric coverage deterministically', () => {
    const state = createInitialState(scenario, 's1');
    applyCoverage(state, scenario, 'Do you have any allergies? And do you smoke?');
    applyCoverage(state, scenario, 'Did the pain start around your belly button?');
    const view = toStateView(state, scenario);
    expect(view.history.items.find((i) => i.id === 'allergies')?.covered).toBe(true);
    expect(view.history.items.find((i) => i.id === 'smoking')?.covered).toBe(true);
    expect(view.redFlags.items.find((i) => i.id === 'migration')?.covered).toBe(true);
  });
});

describe('agent tools', () => {
  it('gates clinical tools until the examination phase', () => {
    expect(toolsForPhase('history').map((t) => t.function.name)).not.toContain('perform_examination');
    expect(toolsForPhase('examination').map((t) => t.function.name)).toContain('perform_examination');
  });

  it('looks up the patient record', () => {
    const state = createInitialState(scenario, 's');
    const outcome = executeTool('lookup_patient_record', '{"section":"allergies"}', { scenario, state, callId: 'c1' });
    expect(outcome.ok).toBe(true);
    expect(outcome.output).toContain('Penicillin');
  });

  it('returns a vitals card that responds to pain', () => {
    const state = createInitialState(scenario, 's');
    const baseline = computeVitals(scenario, state);
    state.painScore += 2;
    expect(computeVitals(scenario, state).heartRate).toBeGreaterThan(baseline.heartRate);
    const outcome = executeTool('get_vital_signs', '{}', { scenario, state, callId: 'c2' });
    expect(outcome.card?.kind).toBe('vitals');
    expect(state.vitalsChecks).toBe(1);
  });

  it('records examinations and emits findings', () => {
    const state = createInitialState(scenario, 's');
    const outcome = executeTool('perform_examination', '{"region":"abdomen"}', { scenario, state, callId: 'c3' });
    expect(outcome.card?.kind).toBe('examination');
    expect(state.examined).toContain('abdomen');
    expect(outcome.output).not.toContain('McBurney'); // findings are for the doctor only
  });

  it('maps lay test names to investigation panels', () => {
    expect(matchInvestigations(scenario, 'some bloods').map(([id]) => id)).toEqual(expect.arrayContaining(['fbc', 'crp', 'u_e']));
    expect(matchInvestigations(scenario, 'an ECG').map(([id]) => id)).toEqual(['ecg']);
    const state = createInitialState(scenario, 's');
    const missing = executeTool('order_investigation', '{"test":"MRI brain"}', { scenario, state, callId: 'c4' });
    expect(missing.card?.kind === 'investigation' && missing.card.available).toBe(false);
  });

  it('clamps patient state changes (guardrail)', () => {
    const state = createInitialState(scenario, 's');
    const outcome = executeTool('update_patient_state', '{"pain_score":0,"anxiety":10,"reason":"miracle"}', { scenario, state, callId: 'c5' });
    expect(state.painScore).toBe(scenario.baselineState.painScore - 2);
    expect(state.anxiety).toBe(scenario.baselineState.anxiety + 2);
    expect(outcome.guardrails[0]?.action).toBe('clamped');
  });

  it('rejects unknown tools and malformed arguments safely', () => {
    const state = createInitialState(scenario, 's');
    expect(executeTool('rm_rf', '{}', { scenario, state, callId: 'x' }).ok).toBe(false);
    expect(executeTool('perform_examination', 'not json', { scenario, state, callId: 'y' }).ok).toBe(false);
  });
});

describe('scenario integrity', () => {
  it.each(listScenarios().map((s) => [s.id, s] as const))('%s is internally consistent', (_id, s) => {
    const ids = s.dossier.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(s.rubric.history.length).toBeGreaterThan(10);
    expect(s.rubric.redFlags.length).toBeGreaterThanOrEqual(5);
    expect(s.diagnosis.acceptedAliases.length).toBeGreaterThan(0);
    for (const item of [...s.rubric.history, ...s.rubric.redFlags]) for (const p of item.patterns) expect(() => new RegExp(p, 'i')).not.toThrow();
  });
});
