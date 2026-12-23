import { randomUUID } from 'node:crypto';
import type { SessionResponse } from '../shared/types.js';
import { signState } from '../server/agent/session.js';
import { createInitialState, toStateView } from '../server/agent/state.js';
import { RATE_LIMITS } from '../server/config.js';
import { createHandler, json, readJson } from '../server/http.js';
import { requireScenario, toSummary } from '../server/scenarios/index.js';
import { SessionRequestSchema } from '../server/schemas.js';
import { enforceDistributedRateLimit } from '../server/rateLimit.js';

/** POST /api/session – starts a consultation and returns a signed session token. */
export const POST = createHandler('session', async (req, ctx) => {
  await enforceDistributedRateLimit(`session:${ctx.ip}`, RATE_LIMITS.session);
  const { scenarioId } = await readJson(req, SessionRequestSchema, 4096);
  const scenario = requireScenario(scenarioId);
  const state = createInitialState(scenario, randomUUID());
  ctx.log.info('session.created', { scenarioId, sessionId: state.sessionId });

  const response: SessionResponse = {
    sessionToken: signState(state),
    state: toStateView(state, scenario),
    scenario: toSummary(scenario),
    openingLine: scenario.persona.openingLine,
  };
  return json(response);
});
