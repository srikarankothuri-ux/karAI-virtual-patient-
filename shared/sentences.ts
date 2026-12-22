/**
 * Streaming sentence segmentation used for sentence-level TTS.
 *
 * Design notes:
 * - A boundary is only accepted when punctuation is followed by whitespace. While
 *   streaming, "37." might be followed by "5", so end-of-buffer punctuation waits
 *   for the next token (or an explicit flush).
 * - Common abbreviations (Dr., Mr., e.g.) never terminate a sentence, which avoids
 *   the avatar pausing mid-thought on "Dr. Patel".
 */

const ABBREVIATIONS = new Set(['dr', 'mr', 'mrs', 'ms', 'mx', 'st', 'vs', 'etc', 'approx', 'no', 'e.g', 'i.e', 'prof', 'sr', 'jr']);

const BOUNDARY = /[.!?\u2026]+["')\]]*(?=\s)/g;

export interface SentenceSplit {
  sentences: string[];
  remainder: string;
}

export function extractCompleteSentences(buffer: string): SentenceSplit {
  const sentences: string[] = [];
  let start = 0;
  BOUNDARY.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = BOUNDARY.exec(buffer)) !== null) {
    const end = match.index + match[0].length;
    if (match[0].startsWith('.') && endsWithAbbreviation(buffer.slice(start, match.index))) continue;
    const sentence = buffer.slice(start, end).trim();
    if (sentence) sentences.push(sentence);
    start = end;
  }

  return { sentences, remainder: buffer.slice(start) };
}

function endsWithAbbreviation(text: string): boolean {
  const lastWord = text.trim().split(/\s+/).pop()?.toLowerCase().replace(/^[("'[]+/, '');
  return lastWord ? ABBREVIATIONS.has(lastWord) : false;
}

/** Incremental wrapper: push token deltas, receive completed sentences. */
export class SentenceStream {
  private buffer = '';

  push(delta: string): string[] {
    this.buffer += delta;
    const { sentences, remainder } = extractCompleteSentences(this.buffer);
    this.buffer = remainder;
    return sentences;
  }

  flush(): string[] {
    const rest = this.buffer.trim();
    this.buffer = '';
    return rest ? [rest] : [];
  }
}
