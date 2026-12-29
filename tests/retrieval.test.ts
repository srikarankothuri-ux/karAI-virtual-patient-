import { describe, expect, it } from 'vitest';
import { evaluateRetrieval } from '../evals/retrieval';
import { Bm25Index, stem, tokenize } from '../server/rag/bm25';
import { buildRetrievalQuery } from '../server/rag/retriever';

describe('BM25 retriever', () => {
  it('adds shared concept tokens for lay and clinical synonyms', () => {
    const a = tokenize('Do you smoke?');
    const b = tokenize('cigarettes');
    expect(a.filter((t) => t.startsWith('#')).some((c) => b.includes(c))).toBe(true);
  });

  it('normalises inflections including consonant doubling', () => {
    expect(stem('travelled')).toBe('travel');
    expect(stem('stopped')).toBe('stop');
    expect(stem('swelling')).toBe('swell');
    expect(stem('vomiting')).toBe('vomit');
  });

  it('disambiguates "would like" (desire) from "feel like" (pain character)', () => {
    const desire = tokenize('What would you like us to do today?');
    const character = tokenize('What does the pain feel like?');
    const describeConcept = tokenize('describe').find((t) => t.startsWith('#'));
    const wantConcept = tokenize('want').find((t) => t.startsWith('#'));
    expect(desire).toContain(wantConcept);
    expect(desire).not.toContain(describeConcept);
    expect(character).toContain(describeConcept);
    expect(tokenize("I'd like some pain relief")).toContain(wantConcept);
  });

  it('ranks the most relevant document first', () => {
    const index = new Bm25Index([
      { id: 'meds', section: 'medications', text: 'I take metformin tablets twice a day.' },
      { id: 'smoke', section: 'social', text: 'I smoke twenty cigarettes a day.' },
      { id: 'pain', section: 'pain', text: 'The pain is crushing and heavy.' },
    ]);
    expect(index.search('Do you take any medicines?', 1)[0]?.id).toBe('meds');
    expect(index.search('How heavy is the pain?', 1)[0]?.id).toBe('pain');
    expect(index.search('xyzzy', 3)).toEqual([]);
  });

  it('meets the recall@3 quality bar on the labelled dataset', () => {
    const report = evaluateRetrieval(3);
    if (report.misses.length) console.info('retrieval misses', report.misses);
    expect(report.recallAtK).toBeGreaterThanOrEqual(0.9);
    expect(report.mrr).toBeGreaterThan(0.75);
  });
});

describe('conversational query rewriting', () => {
  it('expands short anaphoric follow-ups with the previous doctor turn', () => {
    const query = buildRetrievalQuery([
      { role: 'user', content: 'Do you have any pain in your legs?' },
      { role: 'assistant', content: 'My right calf aches.' },
      { role: 'user', content: 'How long has that been?' },
    ]);
    expect(query).toContain('legs');
  });

  it('keeps self-contained questions unchanged', () => {
    const query = buildRetrievalQuery([
      { role: 'user', content: 'Hello' },
      { role: 'user', content: 'Have you travelled abroad recently on a long flight?' },
    ]);
    expect(query).toBe('Have you travelled abroad recently on a long flight?');
  });
});
