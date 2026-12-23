import { randomUUID } from 'node:crypto';
import type { ConsultationPhase, TurnMetrics } from '../shared/types.js';
import type { Logger } from './logger.js';

export interface TelemetryTrace {
  requestId: string;
  type: 'chat' | 'debrief';
  scenarioId: string;
  timestamp: string;
  durationMs: number;
  phase?: ConsultationPhase;
  turn?: number;
  metrics?: TurnMetrics;
  tools?: string[];
  guardrails?: string[];
  debriefScore?: number;
  debriefGrade?: string;
}

export function isLangfuseConfigured(): boolean {
  return Boolean(process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY);
}

export function isWebhookTelemetryConfigured(): boolean {
  return Boolean(process.env.KARAI_TRACE_WEBHOOK_URL);
}

/**
 * Non-blocking external trace exporter (Langfuse ingestion API + generic webhook).
 * Never throws or blocks the streaming response path.
 */
export function emitTrace(trace: TelemetryTrace, log?: Logger): void {
  if (isLangfuseConfigured()) {
    const baseUrl = (process.env.LANGFUSE_BASE_URL || 'https://cloud.langfuse.com').replace(/\/+$/, '');
    const auth = Buffer.from(`${process.env.LANGFUSE_PUBLIC_KEY}:${process.env.LANGFUSE_SECRET_KEY}`).toString('base64');

    const batch = [
      {
        id: randomUUID(),
        type: 'trace-create',
        timestamp: trace.timestamp,
        body: {
          id: trace.requestId,
          name: `karai.${trace.type}`,
          timestamp: trace.timestamp,
          tags: [trace.scenarioId, ...(trace.phase ? [trace.phase] : [])],
          metadata: {
            durationMs: trace.durationMs,
            turn: trace.turn,
            tools: trace.tools,
            guardrails: trace.guardrails,
            metrics: trace.metrics,
            debriefScore: trace.debriefScore,
            debriefGrade: trace.debriefGrade,
          },
        },
      },
    ];

    void fetch(`${baseUrl}/api/public/ingestion`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ batch }),
      signal: AbortSignal.timeout(2000),
    }).catch((err) => {
      log?.warn('telemetry.langfuse_failed', { error: err instanceof Error ? err.message : String(err) });
    });
  }

  const webhook = process.env.KARAI_TRACE_WEBHOOK_URL;
  if (webhook) {
    void fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trace),
      signal: AbortSignal.timeout(2000),
    }).catch((err) => {
      log?.warn('telemetry.webhook_failed', { error: err instanceof Error ? err.message : String(err) });
    });
  }
}
