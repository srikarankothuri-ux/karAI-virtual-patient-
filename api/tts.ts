import { inspectOutputSentence } from '../server/agent/guardrails.js';
import { models, RATE_LIMITS } from '../server/config.js';
import { createHandler, readJson } from '../server/http.js';
import { openaiRequest } from '../server/openai.js';
import { requireScenario } from '../server/scenarios/index.js';
import { TtsRequestSchema } from '../server/schemas.js';
import { enforceDistributedRateLimit } from '../server/rateLimit.js';

/**
 * POST /api/tts – sentence-level speech synthesis. Voice and model are chosen
 * server-side from the scenario so the endpoint cannot be used as a generic TTS proxy.
 */
export const POST = createHandler('tts', async (req, ctx) => {
  await enforceDistributedRateLimit(`tts:${ctx.ip}`, RATE_LIMITS.tts);
  const { scenarioId, text } = await readJson(req, TtsRequestSchema, 8 * 1024);
  const scenario = requireScenario(scenarioId);
  const safe = inspectOutputSentence(text, scenario).text ?? scenario.persona.fallbackLine;

  const upstream = await openaiRequest('/audio/speech', {
    body: JSON.stringify({ model: models.tts, input: safe, voice: scenario.avatar.ttsVoice, response_format: 'pcm' }),
    headers: { 'Content-Type': 'application/json' },
    signal: req.signal,
    timeoutMs: 20_000,
  });

  return new Response(upstream.body, {
    headers: {
      'Content-Type': 'audio/pcm',
      'X-Audio-Format': 'pcm_s16le; rate=24000; channels=1',
      'Cache-Control': 'no-store',
    },
  });
});
