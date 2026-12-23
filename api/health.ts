import type { HealthResponse } from '../shared/types.js';
import { APP_VERSION, models } from '../server/config.js';
import { createHandler, json } from '../server/http.js';
import { primaryChatCircuit } from '../server/openai.js';
import { isRedisRateLimitConfigured } from '../server/rateLimit.js';
import { isSessionSecretConfigured } from '../server/security.js';
import { isLangfuseConfigured, isWebhookTelemetryConfigured } from '../server/telemetry.js';

/** GET /api/health – liveness + configuration readiness (never exposes values). */
export const GET = createHandler(
  'health',
  async () => {
    const body: HealthResponse = {
      status: 'ok',
      version: APP_VERSION,
      accessCodeRequired: Boolean(process.env.KARAI_ACCESS_CODE),
      configured: {
        openai: Boolean(process.env.OPENAI_API_KEY),
        liveAvatar: Boolean(process.env.LIVEAVATAR_API_KEY),
        sessionSecret: isSessionSecretConfigured(),
      },
      models: {
        chat: models.chat,
        fallbackChat: models.fallbackChat,
        judge: models.judge,
        embedding: models.embedding,
      },
      infrastructure: {
        rateLimiter: isRedisRateLimitConfigured() ? 'upstash-redis' : 'in-memory',
        circuitBreaker: primaryChatCircuit.snapshot().state,
        hybridRag: process.env.KARAI_HYBRID_RAG === 'true',
        telemetry: {
          langfuse: isLangfuseConfigured(),
          webhook: isWebhookTelemetryConfigured(),
        },
      },
    };
    return json(body);
  },
  { public: true },
);
