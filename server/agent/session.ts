import { LIMITS } from '../config.js';
import { HttpError } from '../errors.js';
import type { ScenarioDefinition } from '../scenarios/types.js';
import { signToken, verifyToken } from '../security.js';
import type { SessionState } from './state.js';

export function signState(state: SessionState): string {
  return signToken(state as unknown as Record<string, unknown>, LIMITS.sessionTtlSeconds);
}

export function verifyState(token: string, scenario: ScenarioDefinition): SessionState {
  const payload = verifyToken<SessionState & { exp: number }>(token);
  if (payload.v !== 1 || payload.scenarioId !== scenario.id) {
    throw new HttpError(400, 'invalid_session', 'Session token does not belong to this scenario.');
  }
  const { exp: _exp, ...state } = payload;
  return state;
}
