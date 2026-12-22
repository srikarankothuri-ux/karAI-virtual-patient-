import type { HealthResponse } from '../shared/types.js';
import { APP_VERSION, models } from '../server/config.js';
import { createHandler, json } from '../server/http.js';
import { isSessionSecretConfigured } from '../server/security.js';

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
      models: { chat: models.chat, judge: models.judge },
    };
    return json(body);
  },
  { public: true },
);
