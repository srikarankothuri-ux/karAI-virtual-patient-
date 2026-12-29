/**
 * Lexical retrieval with clinical concept expansion.
 *
 * Why BM25 and not embeddings? Each case corpus is small (~25 facts) and every
 * turn sits on a sub-second voice latency budget. BM25 runs in-process in
 * microseconds with zero network calls, is fully deterministic (so evals are
 * reproducible) and – combined with lay/clinical concept tokens – reaches
 * recall@3 > 0.9 on our labelled retrieval set (see evals/datasets/retrieval.ts).
 * The `Retriever` interface lets a hybrid/embedding retriever drop in later.
 */

const STOPWORDS = new Set(
  'a an and are as at be been but by can could did do does doing for from had has have having he her here hers him his how i if in into is it its just me my of on or our out over please really she so some than that the their them then there these they this those to too up us very was we were what when where which while who why will with would you your yours yourself any anything tell about'.split(' '),
);

/** Lay ↔ clinical synonym groups. Each group becomes a shared concept token. */
const CONCEPT_GROUPS: string[][] = [
  ['pain', 'ache', 'hurt', 'sore', 'discomfort', 'tender', 'painful'],
  ['vomit', 'sick', 'throw', 'nausea', 'nauseous', 'nauseated'],
  ['stool', 'poo', 'bowel', 'diarrhoea', 'diarrhea', 'constipation', 'constipated'],
  ['urine', 'wee', 'pee', 'urinate', 'urinating', 'waterworks', 'burning'],
  ['breath', 'breathless', 'breathing', 'breathe', 'wind', 'puff', 'breathlessness'],
  ['smoke', 'smoker', 'smoking', 'cigarette', 'cigarettes', 'tobacco', 'vape'],
  ['alcohol', 'drink', 'drinking', 'pint', 'pints', 'beer', 'wine', 'units'],
  ['medication', 'medicine', 'medicines', 'tablet', 'tablets', 'pill', 'pills', 'drug', 'prescription', 'prescribed'],
  ['allergy', 'allergies', 'allergic', 'reaction'],
  ['family', 'mother', 'father', 'parent', 'parents', 'brother', 'sister', 'mum', 'dad', 'relative'],
  ['fever', 'temperature', 'hot', 'sweat', 'sweaty', 'sweating', 'shiver', 'shivery', 'rigor', 'clammy'],
  ['work', 'job', 'occupation', 'living', 'career'],
  ['leg', 'legs', 'calf', 'calves', 'swell', 'swelling', 'swollen'],
  ['travel', 'travelled', 'traveled', 'travelling', 'flight', 'flights', 'fly', 'flew', 'flying', 'holiday', 'trip', 'journey', 'abroad', 'plane', 'overseas', 'away'],
  ['cough', 'coughing', 'sputum', 'phlegm', 'spit'],
  ['eat', 'ate', 'eaten', 'appetite', 'food', 'meal', 'hungry'],
  ['worry', 'worried', 'worries', 'worrying', 'concern', 'concerned', 'concerns', 'scared', 'afraid', 'anxious', 'frightened', 'fear'],
  ['operation', 'surgery', 'surgical', 'procedure', 'operated', 'keyhole'],
  ['start', 'started', 'begin', 'began', 'onset', 'came', 'long'],
  ['worse', 'aggravate', 'exacerbate', 'trigger'],
  ['better', 'ease', 'eased', 'relieve', 'relief', 'help', 'helped'],
  ['scale', 'score', 'severe', 'severity', 'bad', 'worst', 'ten'],
  ['radiate', 'radiating', 'spread', 'spreading', 'move', 'moved', 'travel'],
  ['describe', 'character', 'feel', 'like', 'kind', 'sharp', 'dull', 'heavy', 'stabbing', 'crushing', 'tight'],
  ['faint', 'fainted', 'collapse', 'blackout', 'dizzy', 'lightheaded', 'unconscious'],
  ['heart', 'palpitations', 'racing', 'pounding', 'fluttering'],
  ['testicle', 'testicles', 'testes', 'scrotum', 'groin', 'balls'],
  ['live', 'home', 'house', 'flat', 'wife', 'partner', 'husband', 'children', 'kids'],
  ['think', 'idea', 'ideas', 'cause', 'reckon'],
  ['expect', 'expectation', 'hope', 'hoping', 'want'],
  ['blood', 'bleeding', 'bloody'],
  ['history', 'condition', 'conditions', 'illness', 'problems', 'diagnosed'],
];

export function stem(token: string): string {
  let out = token;
  if (out.length > 5 && out.endsWith('ing')) out = out.slice(0, -3);
  else if (out.length > 4 && out.endsWith('ed')) out = out.slice(0, -2);
  else if (out.length > 3 && out.endsWith('s') && !out.endsWith('ss')) return out.slice(0, -1);
  else return out;
  // Undo consonant doubling from inflection: travelled → travel, stopped → stop (but keep swell, fall, add).
  if (/ll$/.test(out) ? out.length >= 7 : /([bdgmnprt])\1$/.test(out) && out.length >= 5) out = out.slice(0, -1);
  return out;
}

const CONCEPT_OF = new Map<string, string[]>();
CONCEPT_GROUPS.forEach((group, index) => {
  for (const word of group) {
    for (const form of new Set([word, stem(word)])) {
      const existing = CONCEPT_OF.get(form) ?? [];
      if (!existing.includes(`#c${index}`)) existing.push(`#c${index}`);
      CONCEPT_OF.set(form, existing);
    }
  }
});

/**
 * Phrase-level word-sense disambiguation applied before tokenising.
 * "would (you) like" / "I'd like" express desire (\u2192 want/expect), not the
 * comparative "what does it feel like" that maps to the pain-character concept.
 * Eval-caught: "What would you like us to do today?" was retrieving pain character.
 */
const PHRASE_SENSES: Array<[RegExp, string]> = [
  [/\bwould\s+(?:you|we|they|i|he|she)?\s*like\b/g, ' want '],
  [/\b(?:i|you|we|they|he|she)['\u2019]d\s+like\b/g, ' want '],
];

export function tokenize(text: string): string[] {
  let normalised = text.toLowerCase();
  for (const [pattern, replacement] of PHRASE_SENSES) normalised = normalised.replace(pattern, replacement);
  const words = normalised
    .replace(/[\u2019']/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w));
  const tokens: string[] = [];
  for (const word of words) {
    const stemmed = stem(word);
    tokens.push(stemmed);
    for (const concept of CONCEPT_OF.get(word) ?? CONCEPT_OF.get(stemmed) ?? []) tokens.push(concept);
  }
  return tokens;
}

export interface IndexDocument {
  id: string;
  section: string;
  text: string;
  /** Extra indexed (not displayed) terms, e.g. lay keywords. */
  extra?: string;
}

export interface SearchHit {
  id: string;
  section: string;
  text: string;
  score: number;
}

export class Bm25Index {
  private readonly docs: Array<IndexDocument & { tf: Map<string, number>; length: number }>;
  private readonly df = new Map<string, number>();
  private readonly avgLength: number;

  constructor(documents: IndexDocument[], private readonly k1 = 1.2, private readonly b = 0.75) {
    this.docs = documents.map((doc) => {
      const tokens = tokenize(`${doc.text} ${doc.extra ?? ''}`);
      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { ...doc, tf, length: tokens.length };
    });
    this.avgLength = this.docs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, this.docs.length);
  }

  private idf(term: string): number {
    const n = this.docs.length;
    const df = this.df.get(term) ?? 0;
    return Math.log(1 + (n - df + 0.5) / (df + 0.5));
  }

  search(query: string, k = 4): SearchHit[] {
    const terms = [...new Set(tokenize(query))];
    if (terms.length === 0) return [];

    const scored = this.docs.map((doc) => {
      let score = 0;
      for (const term of terms) {
        const freq = doc.tf.get(term);
        if (!freq) continue;
        // Concept tokens get slightly lower weight than exact lexical matches.
        const weight = term.startsWith('#') ? 0.7 : 1;
        const norm = freq + this.k1 * (1 - this.b + (this.b * doc.length) / this.avgLength);
        score += weight * this.idf(term) * ((freq * (this.k1 + 1)) / norm);
      }
      return { doc, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k)
      .map(({ doc, score }) => ({ id: doc.id, section: doc.section, text: doc.text, score: Number(score.toFixed(3)) }));
  }
}
