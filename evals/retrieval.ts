import { retrieve } from '../server/rag/retriever.js';
import { requireScenario } from '../server/scenarios/index.js';
import { RETRIEVAL_CASES, type RetrievalCase } from './datasets/retrieval.js';

export interface RetrievalReport {
  k: number;
  cases: number;
  recallAtK: number;
  mrr: number;
  misses: Array<{ scenarioId: string; query: string; expected: string[]; got: string[] }>;
}

export function evaluateRetrieval(k = 3, cases: RetrievalCase[] = RETRIEVAL_CASES): RetrievalReport {
  let hits = 0;
  let reciprocal = 0;
  const misses: RetrievalReport['misses'] = [];

  for (const c of cases) {
    const results = retrieve(requireScenario(c.scenarioId), c.query, 10).map((r) => r.id);
    const rank = results.findIndex((id) => c.expected.includes(id));
    if (rank >= 0 && rank < k) hits += 1;
    else misses.push({ scenarioId: c.scenarioId, query: c.query, expected: c.expected, got: results.slice(0, k) });
    if (rank >= 0) reciprocal += 1 / (rank + 1);
  }

  return { k, cases: cases.length, recallAtK: hits / cases.length, mrr: reciprocal / cases.length, misses };
}
