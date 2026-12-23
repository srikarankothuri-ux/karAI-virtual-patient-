/**
 * Lightweight circuit breaker + retry-with-backoff primitives for upstream AI calls.
 * Protects voice-latency budgets from cascading provider outages (429 / 5xx).
 */

export type CircuitState = 'closed' | 'open' | 'half_open';

export interface CircuitSnapshot {
  state: CircuitState;
  failures: number;
  openedAt: number | null;
}

export class CircuitBreaker {
  private state: CircuitState = 'closed';
  private failures = 0;
  private openedAt: number | null = null;

  constructor(
    private readonly failureThreshold = 4,
    private readonly cooldownMs = 30_000,
  ) {}

  canAttempt(now = Date.now()): boolean {
    if (this.state === 'closed') return true;
    if (this.state === 'open') {
      if (this.openedAt !== null && now - this.openedAt >= this.cooldownMs) {
        this.state = 'half_open';
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openedAt = null;
    this.state = 'closed';
  }

  recordFailure(now = Date.now()): void {
    this.failures += 1;
    if (this.state === 'half_open' || this.failures >= this.failureThreshold) {
      this.state = 'open';
      this.openedAt = now;
    }
  }

  snapshot(now = Date.now()): CircuitSnapshot {
    const effective: CircuitState =
      this.state === 'open' && this.openedAt !== null && now - this.openedAt >= this.cooldownMs
        ? 'half_open'
        : this.state;
    return { state: effective, failures: this.failures, openedAt: this.openedAt };
  }

  reset(): void {
    this.state = 'closed';
    this.failures = 0;
    this.openedAt = null;
  }
}

export function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504;
}

export async function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
