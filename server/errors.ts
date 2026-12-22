/**
 * Typed HTTP error. `message` is safe to show to end users; `internal` is only
 * ever written to server logs (it may contain upstream provider details).
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly options: { headers?: Record<string, string>; details?: unknown; internal?: unknown } = {},
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}
