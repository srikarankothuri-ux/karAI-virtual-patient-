import { randomUUID } from 'node:crypto';
import type { ZodType } from 'zod';
import type { ApiErrorBody } from '../shared/types.js';
import { HttpError } from './errors.js';
import { createLogger, type Logger } from './logger.js';
import { checkAccessCode } from './security.js';

export interface RequestContext {
  requestId: string;
  ip: string;
  log: Logger;
  startedAt: number;
}

export type RouteHandler = (req: Request, ctx: RequestContext) => Promise<Response>;

export function json(data: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(JSON.stringify(data), {
    status: init.status ?? 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...init.headers },
  });
}

export function errorBody(code: string, message: string, details?: unknown): ApiErrorBody {
  return { error: { code, message, ...(details === undefined ? {} : { details }) } };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

export async function readJson<T>(req: Request, schema: ZodType<T, any, any>, maxBytes = 256 * 1024): Promise<T> {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new HttpError(413, 'payload_too_large', 'Request body is too large.');

  const text = await req.text();
  if (Buffer.byteLength(text) > maxBytes) throw new HttpError(413, 'payload_too_large', 'Request body is too large.');

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(400, 'invalid_json', 'Request body must be valid JSON.');
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, 'invalid_request', 'Request validation failed.', {
      details: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    });
  }
  return parsed.data;
}

/**
 * Wraps every route with: request ids, access-code enforcement, structured
 * logging, latency measurement and a uniform error envelope.
 */
export function createHandler(route: string, handler: RouteHandler, options: { public?: boolean } = {}) {
  return async (req: Request): Promise<Response> => {
    const incomingId = req.headers.get('x-request-id');
    const requestId = incomingId && /^[\w-]{8,64}$/.test(incomingId) ? incomingId : randomUUID();
    const ctx: RequestContext = {
      requestId,
      ip: getClientIp(req),
      log: createLogger({ route, requestId }),
      startedAt: Date.now(),
    };

    try {
      if (!options.public) checkAccessCode(req);
      const response = await handler(req, ctx);
      response.headers.set('X-Request-Id', requestId);
      ctx.log.info('request.completed', { method: req.method, status: response.status, durationMs: Date.now() - ctx.startedAt });
      return response;
    } catch (error) {
      if (error instanceof HttpError) {
        ctx.log.warn('request.rejected', {
          status: error.status,
          code: error.code,
          durationMs: Date.now() - ctx.startedAt,
          ...(error.options.internal ? { internal: error.options.internal } : {}),
        });
        return json(errorBody(error.code, error.message, error.options.details), {
          status: error.status,
          headers: { ...error.options.headers, 'X-Request-Id': requestId },
        });
      }
      ctx.log.error('request.failed', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      return json(errorBody('internal_error', 'Something went wrong. Please try again.'), {
        status: 500,
        headers: { 'X-Request-Id': requestId },
      });
    }
  };
}
