import type { ChatMessage, RetrievedChunk } from '../../shared/types.js';
import type { ScenarioDefinition } from '../scenarios/types.js';
import { Bm25Index } from './bm25.js';

export interface Retriever {
  search(scenario: ScenarioDefinition, query: string, k: number): RetrievedChunk[];
}

const indexCache = new Map<string, Bm25Index>();

function indexFor(scenario: ScenarioDefinition): Bm25Index {
  let index = indexCache.get(scenario.id);
  if (!index) {
    index = new Bm25Index(
      scenario.dossier.map((fact) => ({ id: fact.id, section: fact.section, text: fact.text, extra: fact.keywords?.join(' ') })),
    );
    indexCache.set(scenario.id, index);
  }
  return index;
}

export const bm25Retriever: Retriever = {
  search: (scenario, query, k) => indexFor(scenario).search(query, k),
};

const ANAPHORA = /\b(it|that|this|those|they|them|then|there|he|she|one)\b/i;

/**
 * Conversational query rewriting (deterministic): short or anaphoric follow-ups
 * such as "how long has that been going on?" are expanded with the previous
 * doctor turn so retrieval keeps the topic.
 */
export function buildRetrievalQuery(messages: ChatMessage[]): string {
  const userTurns = messages.filter((m) => m.role === 'user').map((m) => m.content);
  const latest = userTurns.at(-1) ?? '';
  const previous = userTurns.at(-2);
  const wordCount = latest.split(/\s+/).filter(Boolean).length;
  if (previous && (wordCount < 6 || ANAPHORA.test(latest))) return `${latest} ${previous}`;
  return latest;
}

export function retrieve(scenario: ScenarioDefinition, query: string, k = 4, retriever: Retriever = bm25Retriever): RetrievedChunk[] {
  return retriever.search(scenario, query, k);
}
