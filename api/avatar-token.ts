import type { AvatarTokenResponse } from '../shared/types.js';
import { RATE_LIMITS, requireEnv } from '../server/config.js';
import { HttpError } from '../server/errors.js';
import { createHandler, json, readJson } from '../server/http.js';
import { liveAvatarConfig, requireScenario } from '../server/scenarios/index.js';
import { AvatarTokenRequestSchema } from '../server/schemas.js';
import { enforceDistributedRateLimit } from '../server/rateLimit.js';

/**
 * POST /api/avatar-token – mints a short-lived LiveAvatar session token.
 * Only this route touches LIVEAVATAR_API_KEY; the browser then uses the
 * scoped session token for start / keep-alive / stop.
 */
export const POST = createHandler('avatar-token', async (req, ctx) => {
  await enforceDistributedRateLimit(`avatar:${ctx.ip}`, RATE_LIMITS.avatar);
  const apiKey = requireEnv('LIVEAVATAR_API_KEY');
  const { scenarioId } = await readJson(req, AvatarTokenRequestSchema, 4096);
  const scenario = requireScenario(scenarioId);
  const { avatarId, voiceId } = liveAvatarConfig(scenario);

  let upstream: Response;
  try {
    upstream = await fetch('https://api.liveavatar.com/v1/sessions/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Api-Key': apiKey },
      body: JSON.stringify({
        mode: 'LITE',
        avatar_id: avatarId,
        is_sandbox: process.env.KARAI_LIVEAVATAR_SANDBOX === 'true',
        activity_idle_timeout: 600,
        avatar_persona: { voice_id: voiceId },
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new HttpError(502, 'avatar_unavailable', 'The video avatar service could not be reached.', { internal: String(error) });
  }

  if (!upstream.ok) {
    const detail = (await upstream.text().catch(() => '')).slice(0, 500);
    throw new HttpError(502, 'avatar_unavailable', `The video avatar service rejected the request (${upstream.status}).`, {
      internal: { upstreamStatus: upstream.status, detail },
    });
  }

  const payload = (await upstream.json()) as { data?: { session_token?: string; session_id?: string } };
  if (!payload.data?.session_token || !payload.data.session_id) {
    throw new HttpError(502, 'avatar_unavailable', 'The video avatar service returned an unexpected response.');
  }

  const body: AvatarTokenResponse = { sessionToken: payload.data.session_token, sessionId: payload.data.session_id };
  return json(body);
});
