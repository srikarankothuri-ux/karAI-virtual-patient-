import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as healthGet } from '../api/health';
import { retrieveGuidelines } from '../server/rag/guidelines';
import { clearVectorIndexCache, cosineSimilarity, DenseVectorIndex, hybridRetrieve, reciprocalRankFusion } from '../server/rag/hybrid';
import { enforceDistributedRateLimit, isRedisRateLimitConfigured } from '../server/rateLimit';
import { CircuitBreaker, isTransientStatus } from '../server/resilience';
import { requireScenario } from '../server/scenarios';
import { resetRateLimits } from '../server/security';

const originalFetch = globalThis.fetch;

beforeEach(() => {
  resetRateLimits();
  clearVectorIndexCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  delete process.env.KARAI_HYBRID_RAG;
  vi.restoreAllMocks();
});

describe('CircuitBreaker & transient status', () => {
  it('opens after threshold failures and recovers via half_open after cooldown', () => {
    const cb = new CircuitBreaker(3, 10_000);
    expect(cb.canAttempt(0)).toBe(true);
    cb.recordFailure(100);
    cb.recordFailure(200);
    expect(cb.snapshot(250).state).toBe('closed');
    cb.recordFailure(300);
    expect(cb.snapshot(350).state).toBe('open');
    expect(cb.canAttempt(5_000)).toBe(false);

    // After cooldown elapses, transitions to half_open and allows probe
    expect(cb.canAttempt(10_500)).toBe(true);
    expect(cb.snapshot(10_500).state).toBe('half_open');

    // Probe failure immediately re-opens
    cb.recordFailure(10_600);
    expect(cb.snapshot(10_600).state).toBe('open');

    // After next cooldown, probe success closes the circuit
    expect(cb.canAttempt(21_000)).toBe(true);
    cb.recordSuccess();
    expect(cb.snapshot(21_100).state).toBe('closed');
    expect(cb.snapshot(21_100).failures).toBe(0);
  });

  it('identifies transient HTTP statuses accurately', () => {
    expect(isTransientStatus(429)).toBe(true);
    expect(isTransientStatus(503)).toBe(true);
    expect(isTransientStatus(400)).toBe(false);
    expect(isTransientStatus(401)).toBe(false);
  });
});

describe('Hybrid RAG (Vector + BM25 + RRF)', () => {
  it('computes cosine similarity and ranks dense vectors', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);

    const idx = new DenseVectorIndex([
      { id: 'a', section: 'pain', text: 'sharp pain', vector: [0.9, 0.1] },
      { id: 'b', section: 'social', text: 'teacher', vector: [0.1, 0.9] },
    ]);
    const hits = idx.search([1, 0], 1);
    expect(hits[0]?.id).toBe('a');
  });

  it('merges ranked lists via Reciprocal Rank Fusion', () => {
    const bm25 = [
      { id: 'doc1', section: 's', text: 't1', score: 3.1 },
      { id: 'doc2', section: 's', text: 't2', score: 2.0 },
    ];
    const dense = [
      { id: 'doc2', section: 's', text: 't2', score: 0.91 },
      { id: 'doc3', section: 's', text: 't3', score: 0.85 },
    ];
    const fused = reciprocalRankFusion([{ hits: bm25 }, { hits: dense }], 3);
    // doc2 appears in both lists, so it outranks doc1 and doc3
    expect(fused[0]?.id).toBe('doc2');
    expect(fused.map((f) => f.id)).toEqual(['doc2', 'doc1', 'doc3']);
  });

  it('uses injected embeddings in hybrid mode and falls back to BM25 on embedding error', async () => {
    const scenario = requireScenario('acute-appendicitis');
    const fakeEmbed = vi.fn(async (texts: string[]) =>
      texts.map((t) => (t.toLowerCase().includes('penicillin') || t.toLowerCase().includes('allergy') ? [1, 0] : [0, 1])),
    );

    const hybrid = await hybridRetrieve(scenario, 'any reaction to antibiotics?', 3, { embedFn: fakeEmbed });
    expect(hybrid.mode).toBe('hybrid');
    expect(hybrid.chunks.some((c) => c.id === 'app-allergy')).toBe(true);

    clearVectorIndexCache();
    const failingEmbed = vi.fn(async () => {
      throw new Error('upstream embeddings down');
    });
    const fallback = await hybridRetrieve(scenario, 'Do you have any allergies?', 3, { embedFn: failingEmbed });
    expect(fallback.mode).toBe('bm25');
    expect(fallback.chunks.some((c) => c.id === 'app-allergy')).toBe(true);
  });

  it('retrieves NHS/NICE clinical guidelines per scenario', () => {
    const app = retrieveGuidelines('acute-appendicitis', 'penicillin allergy antibiotics', 2);
    expect(app.length).toBeGreaterThan(0);
    expect(app.some((g) => g.text.toLowerCase().includes('penicillin'))).toBe(true);

    const acs = retrieveGuidelines('acute-coronary-syndrome', 'taxi driver DVLA', 2);
    expect(acs.some((g) => g.text.includes('DVLA'))).toBe(true);
  });
});

describe('Distributed rate limiter (Upstash Redis + fallback)', () => {
  it('uses Upstash REST pipeline when configured and throws 429 over capacity', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
    expect(isRedisRateLimitConfigured()).toBe(true);

    let counter = 0;
    globalThis.fetch = vi.fn(async () => {
      counter += 1;
      return new Response(JSON.stringify([{ result: counter }, { result: 1 }]), { status: 200 });
    }) as typeof fetch;

    const rule = { capacity: 2, refillPerMinute: 2 };
    await enforceDistributedRateLimit('ip:1.2.3.4', rule);
    await enforceDistributedRateLimit('ip:1.2.3.4', rule);
    await expect(enforceDistributedRateLimit('ip:1.2.3.4', rule)).rejects.toMatchObject({ status: 429 });
  });

  it('fails open to in-memory limiter if Upstash is unreachable', async () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';

    globalThis.fetch = vi.fn(async () => {
      throw new Error('network down');
    }) as typeof fetch;

    const rule = { capacity: 2, refillPerMinute: 1 };
    await enforceDistributedRateLimit('ip:9.9.9.9', rule);
    await enforceDistributedRateLimit('ip:9.9.9.9', rule);
    await expect(enforceDistributedRateLimit('ip:9.9.9.9', rule)).rejects.toMatchObject({ status: 429 });
  });
});

describe('Health endpoint infrastructure reporting', () => {
  it('reports circuit breaker, rate limiter, hybridRag and telemetry status without secrets', async () => {
    const res = await healthGet(new Request('http://localhost/api/health'));
    const body = (await res.json()) as any;
    expect(res.status).toBe(200);
    expect(body.infrastructure).toEqual({
      rateLimiter: 'in-memory',
      circuitBreaker: 'closed',
      hybridRag: false,
      telemetry: { langfuse: false, webhook: false },
    });
    expect(body.models.fallbackChat).toBeDefined();
    expect(body.models.embedding).toBe('text-embedding-3-small');
  });
});
