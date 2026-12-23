import { verifyState } from '../server/agent/session.js';
import { RATE_LIMITS } from '../server/config.js';
import { generateDebrief } from '../server/debrief.js';
import { createHandler, json, readJson } from '../server/http.js';
import { requireScenario } from '../server/scenarios/index.js';
import { DebriefRequestSchema } from '../server/schemas.js';
import { enforceDistributedRateLimit } from '../server/rateLimit.js';
import { emitTrace } from '../server/telemetry.js';

/** POST /api/debrief – OSCE-style scorecard for a finished consultation. */
export const POST = createHandler('debrief', async (req, ctx) => {
  await enforceDistributedRateLimit(`debrief:${ctx.ip}`, RATE_LIMITS.debrief);
  const body = await readJson(req, DebriefRequestSchema);
  const scenario = requireScenario(body.scenarioId);
  const state = verifyState(body.sessionToken, scenario);

  const report = await generateDebrief({
    scenario,
    state,
    messages: body.messages,
    diagnosis: body.diagnosis,
    plan: body.plan,
    log: ctx.log,
    signal: req.signal,
  });
  ctx.log.info('debrief.generated', { scenarioId: scenario.id, score: report.overallScore, grade: report.grade, generatedBy: report.generatedBy });
  emitTrace(
    {
      requestId: ctx.requestId,
      type: 'debrief',
      scenarioId: scenario.id,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - ctx.startedAt,
      debriefScore: report.overallScore,
      debriefGrade: report.grade,
    },
    ctx.log,
  );
  return json(report);
});
