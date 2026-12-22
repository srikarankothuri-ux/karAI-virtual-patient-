import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as chatPost } from '../api/chat';
import { GET as healthGet } from '../api/health';
import { GET as scenariosGet } from '../api/scenarios';
import { POST as sessionPost } from '../api/session';
import { POST as ttsPost } from '../api/tts';
import { signState, verifyState } from '../server/agent/session';
import { createInitialState } from '../server/agent/state';
import { isDiagnosisCorrect } from '../server/debrief';
import { enforceRateLimit, resetRateLimits, signToken, verifyToken } from '../server/security';
import { requireScenario } from '../server/scenarios';

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://localhost/api/x', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1', ...headers }, body: JSON.stringify(body) });

beforeEach(() => resetRateLimits());
afterEach(() => {
  delete process.env.KARAI_ACCESS_CODE;
});

describe('signed session tokens', () => {
  const scenario = requireScenario('acute-appendicitis');

  it('round-trips state', () => {
    const state = createInitialState(scenario, 'abc');
    expect(verifyState(signState(state), scenario).sessionId).toBe('abc');
  });

  it('rejects tampered tokens', () => {
    const token = signState(createInitialState(scenario, 'abc'));
    const [body, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), painScore: 0 })).toString('base64url');
    expect(() => verifyState(`${forged}.${sig}`, scenario)).toThrow(/signature/);
  });

  it('rejects expired tokens', () => {
    const token = signToken({ v: 1 }, -10);
    expect(() => verifyToken(token)).toThrow(/expired/);
  });

  it('rejects a token from another scenario', () => {
    const token = signState(createInitialState(scenario, 'abc'));
    expect(() => verifyState(token, requireScenario('pulmonary-embolism'))).toThrow(/scenario/);
  });
});

describe('rate limiter', () => {
  it('allows bursts up to capacity then returns 429 with Retry-After', () => {
    const rule = { capacity: 3, refillPerMinute: 60 };
    for (let i = 0; i < 3; i++) enforceRateLimit('k', rule, 1000);
    try {
      enforceRateLimit('k', rule, 1000);
      throw new Error('expected rate limit');
    } catch (error) {
      expect((error as { status: number }).status).toBe(429);
      expect((error as { options: { headers: Record<string, string> } }).options.headers['Retry-After']).toBeDefined();
    }
    expect(() => enforceRateLimit('k', rule, 2_100)).not.toThrow(); // refilled after ~1s
  });
});

describe('API routes', () => {
  it('GET /api/health reports configuration without leaking values', async () => {
    const res = await healthGet(new Request('http://localhost/api/health'));
    const body = (await res.json()) as any;
    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
    expect(JSON.stringify(body)).not.toContain('sk-');
    expect(res.headers.get('x-request-id')).toBeTruthy();
  });

  it('GET /api/scenarios lists cases without answer keys', async () => {
    const body = (await (await scenariosGet(new Request('http://localhost/api/scenarios'))).json()) as any;
    expect(body.scenarios).toHaveLength(3);
    const serialised = JSON.stringify(body);
    expect(serialised).not.toContain('acceptedAliases');
    expect(serialised).not.toContain('dossier');
  });

  it('POST /api/session returns a signed token and opening line', async () => {
    const res = await sessionPost(post({ scenarioId: 'acute-coronary-syndrome' }));
    const body = (await res.json()) as any;
    expect(res.status).toBe(200);
    expect(body.sessionToken.split('.')).toHaveLength(2);
    expect(body.state.phase).toBe('greeting');
    expect(body.openingLine.length).toBeGreaterThan(5);
  });

  it('returns 404 for unknown scenarios and 400 for invalid bodies', async () => {
    expect((await sessionPost(post({ scenarioId: 'does-not-exist' }))).status).toBe(404);
    const bad = await chatPost(post({ scenarioId: 'acute-appendicitis', messages: [] }));
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as any).error.code).toBe('invalid_request');
  });

  it('rejects chat turns that do not end with the doctor', async () => {
    const scenario = requireScenario('acute-appendicitis');
    const res = await chatPost(post({ scenarioId: scenario.id, sessionToken: signState(createInitialState(scenario, 'x')), messages: [{ role: 'assistant', content: 'hi' }] }));
    expect(res.status).toBe(400);
  });

  it('enforces the optional access code', async () => {
    process.env.KARAI_ACCESS_CODE = 'letmein';
    expect((await sessionPost(post({ scenarioId: 'acute-appendicitis' }))).status).toBe(401);
    expect((await sessionPost(post({ scenarioId: 'acute-appendicitis' }, { 'x-karai-access': 'letmein' }))).status).toBe(200);
    expect((await healthGet(new Request('http://localhost/api/health'))).status).toBe(200); // public
  });

  it('validates TTS input length', async () => {
    const res = await ttsPost(post({ scenarioId: 'acute-appendicitis', text: 'x'.repeat(5000) }));
    expect(res.status).toBe(400);
  });
});

describe('debrief diagnosis matching', () => {
  it('accepts clinical synonyms', () => {
    expect(isDiagnosisCorrect(requireScenario('acute-appendicitis'), 'Acute appendicitis')).toBe(true);
    expect(isDiagnosisCorrect(requireScenario('acute-coronary-syndrome'), 'NSTEMI')).toBe(true);
    expect(isDiagnosisCorrect(requireScenario('pulmonary-embolism'), 'Provoked PE with DVT')).toBe(true);
  });

  it('rejects wrong answers', () => {
    expect(isDiagnosisCorrect(requireScenario('acute-appendicitis'), 'Gastroenteritis')).toBe(false);
    expect(isDiagnosisCorrect(requireScenario('pulmonary-embolism'), 'Pneumonia')).toBe(false);
  });
});
