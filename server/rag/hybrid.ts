import type { RetrievedChunk } from '../../shared/types.js';
import { createEmbeddings } from '../openai.js';
import type { ScenarioDefinition } from '../scenarios/types.js';
import { bm25Retriever } from './retriever.js';

export type EmbedFn = (texts: string[], signal?: AbortSignal) => Promise<number[][]>;

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i]!;
    const vb = b[i]!;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Reciprocal Rank Fusion (RRF): combines multiple ranked retrieval lists
 * without requiring score calibration between BM25 and cosine similarity.
 */
export function reciprocalRankFusion(
  lists: Array<{ hits: RetrievedChunk[]; weight?: number }>,
  k = 4,
  rrfK = 60,
): RetrievedChunk[] {
  const fused = new Map<string, { chunk: RetrievedChunk; score: number }>();

  for (const { hits, weight = 1 } of lists) {
    hits.forEach((hit, rank) => {
      const contribution = weight / (rrfK + rank + 1);
      const existing = fused.get(hit.id);
      if (existing) {
        existing.score += contribution;
      } else {
        fused.set(hit.id, { chunk: hit, score: contribution });
      }
    });
  }

  return [...fused.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map(({ chunk, score }) => ({
      ...chunk,
      score: Number(score.toFixed(5)),
    }));
}

interface VectorEntry {
  id: string;
  section: string;
  text: string;
  vector: number[];
}

export class DenseVectorIndex {
  constructor(private readonly entries: VectorEntry[]) {}

  search(queryVector: number[], k = 4): RetrievedChunk[] {
    return this.entries
      .map((entry) => ({
        id: entry.id,
        section: entry.section,
        text: entry.text,
        score: Number(cosineSimilarity(queryVector, entry.vector).toFixed(4)),
      }))
      .filter((h) => h.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}

const vectorIndexCache = new Map<string, DenseVectorIndex>();

async function getOrBuildVectorIndex(
  scenario: ScenarioDefinition,
  embedFn: EmbedFn,
  signal?: AbortSignal,
): Promise<DenseVectorIndex> {
  const cached = vectorIndexCache.get(scenario.id);
  if (cached) return cached;

  const texts = scenario.dossier.map((f) => `${f.section}: ${f.text}`);
  const vectors = await embedFn(texts, signal);
  const entries: VectorEntry[] = scenario.dossier.map((fact, idx) => ({
    id: fact.id,
    section: fact.section,
    text: fact.text,
    vector: vectors[idx] ?? [],
  }));
  const index = new DenseVectorIndex(entries);
  vectorIndexCache.set(scenario.id, index);
  return index;
}

export function clearVectorIndexCache(): void {
  vectorIndexCache.clear();
}

/**
 * Hybrid BM25 + Dense Embedding retrieval merged with Reciprocal Rank Fusion.
 * Runs BM25 synchronously; when `KARAI_HYBRID_RAG=true` (or an `embedFn` is
 * injected in tests), augments with OpenAI `text-embedding-3-small` under a
 * strict 700ms latency cap and falls back cleanly to BM25 on timeout/error.
 */
export async function hybridRetrieve(
  scenario: ScenarioDefinition,
  query: string,
  k = 4,
  options: { embedFn?: EmbedFn; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<{ chunks: RetrievedChunk[]; mode: 'hybrid' | 'bm25' }> {
  const candidateK = Math.max(k * 2, 8);
  const bm25Hits = bm25Retriever.search(scenario, query, candidateK);

  const hybridEnabled = Boolean(options.embedFn) || (process.env.KARAI_HYBRID_RAG === 'true' && Boolean(process.env.OPENAI_API_KEY));
  if (!hybridEnabled || !query.trim()) {
    return { chunks: bm25Hits.slice(0, k), mode: 'bm25' };
  }

  const embed = options.embedFn ?? ((texts: string[], sig?: AbortSignal) => createEmbeddings(texts, sig, options.timeoutMs ?? 700));
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 700);
  const combinedSignal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

  try {
    const [index, queryVectors] = await Promise.all([
      getOrBuildVectorIndex(scenario, embed, combinedSignal),
      embed([query], combinedSignal),
    ]);
    const queryVector = queryVectors[0];
    if (!queryVector || queryVector.length === 0) {
      return { chunks: bm25Hits.slice(0, k), mode: 'bm25' };
    }
    const denseHits = index.search(queryVector, candidateK);
    const fused = reciprocalRankFusion(
      [
        { hits: bm25Hits, weight: 1.0 },
        { hits: denseHits, weight: 1.0 },
      ],
      k,
    );
    return { chunks: fused, mode: 'hybrid' };
  } catch {
    return { chunks: bm25Hits.slice(0, k), mode: 'bm25' };
  }
}
