import { createHandler, json } from '../server/http.js';
import { listScenarios, toSummary } from '../server/scenarios/index.js';

/** GET /api/scenarios – public case catalogue (no secrets, no answers). */
export const GET = createHandler(
  'scenarios',
  async () => json({ scenarios: listScenarios().map(toSummary) }, { headers: { 'Cache-Control': 'public, max-age=300' } }),
  { public: true },
);
