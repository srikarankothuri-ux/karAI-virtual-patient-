import { encodeSseEvent } from '../shared/sse.js';
import type { AgentEvent } from '../shared/types.js';
import { runAgentTurn } from '../server/agent/runtime.js';
import { signState, verifyState } from '../server/agent/session.js';
import { toStateView } from '../server/agent/state.js';
import { RATE_LIMITS } from '../server/config.js';
import { HttpError, isAbortError } from '../server/errors.js';
import { createHandler, readJson } from '../server/http.js';
import { requireScenario } from '../server/scenarios/index.js';
import { ChatRequestSchema } from '../server/schemas.js';
import { enforceDistributedRateLimit } from '../server/rateLimit.js';
import { emitTrace } from '../server/telemetry.js';

/**
 * POST /api/chat – one doctor turn, streamed back as Server-Sent Events.
 * Event types are defined by `AgentEvent` in shared/types.ts.
 */
export const POST = createHandler('chat', async (req, ctx) => {
  await enforceDistributedRateLimit(`chat:${ctx.ip}`, RATE_LIMITS.chat);
  const body = await readJson(req, ChatRequestSchema);
  const scenario = requireScenario(body.scenarioId);
  if (body.messages.at(-1)?.role !== 'user') {
    throw new HttpError(400, 'invalid_request', 'The last message must be from the doctor.');
  }
  const state = verifyState(body.sessionToken, scenario);
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const toolsUsed: string[] = [];
      const guardrailsTriggered: string[] = [];
      const emit = (event: AgentEvent) => {
        if (event.type === 'tool_call') toolsUsed.push(event.trace.name);
        if (event.type === 'guardrail') guardrailsTriggered.push(`${event.event.stage}:${event.event.rule}`);
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(encodeSseEvent(event)));
        } catch {
          open = false;
        }
      };

      try {
        const result = await runAgentTurn({ scenario, messages: body.messages, state, requestId: ctx.requestId, signal: req.signal }, emit);
        emit({ type: 'state', state: toStateView(result.state, scenario), sessionToken: signState(result.state) });
        emit({ type: 'metrics', metrics: result.metrics });
        emit({ type: 'done', reply: result.reply });
        ctx.log.info('agent.turn', {
          scenarioId: scenario.id,
          turn: result.state.turn,
          phase: result.state.phase,
          ttftMs: result.metrics.ttftMs,
          firstSentenceMs: result.metrics.firstSentenceMs,
          serverTotalMs: result.metrics.serverTotalMs,
          toolCalls: result.metrics.toolCalls,
          promptTokens: result.metrics.promptTokens,
          completionTokens: result.metrics.completionTokens,
          costUsd: result.metrics.costUsd,
        });
        emitTrace(
          {
            requestId: ctx.requestId,
            type: 'chat',
            scenarioId: scenario.id,
            timestamp: new Date().toISOString(),
            durationMs: result.metrics.serverTotalMs,
            phase: result.state.phase,
            turn: result.state.turn,
            metrics: result.metrics,
            tools: toolsUsed,
            guardrails: guardrailsTriggered,
          },
          ctx.log,
        );
      } catch (error) {
        if (req.signal.aborted || isAbortError(error)) {
          ctx.log.info('agent.turn_aborted');
        } else if (error instanceof HttpError) {
          ctx.log.warn('agent.turn_failed', { code: error.code, internal: error.options.internal });
          emit({ type: 'error', code: error.code, message: error.message });
        } else {
          ctx.log.error('agent.turn_crashed', { error: error instanceof Error ? error.message : String(error) });
          emit({ type: 'error', code: 'internal_error', message: 'The patient could not respond. Please try again.' });
        }
      } finally {
        open = false;
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
});
