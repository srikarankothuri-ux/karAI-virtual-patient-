import { describe, expect, it } from 'vitest';
import { extractCompleteSentences, SentenceStream } from '../shared/sentences';

describe('sentence segmentation', () => {
  it('splits on terminal punctuation followed by whitespace', () => {
    expect(extractCompleteSentences('It hurts. A lot! Really? ')).toEqual({ sentences: ['It hurts.', 'A lot!', 'Really?'], remainder: ' ' });
  });

  it('does not split on abbreviations', () => {
    const { sentences, remainder } = extractCompleteSentences('Thanks Dr. Patel for coming. ');
    expect(sentences).toEqual(['Thanks Dr. Patel for coming.']);
    expect(remainder.trim()).toBe('');
  });

  it('waits for more tokens when punctuation ends the buffer (decimals)', () => {
    const stream = new SentenceStream();
    expect(stream.push('My temperature was 37.')).toEqual([]);
    expect(stream.push('9 this morning. Then')).toEqual(['My temperature was 37.9 this morning.']);
    expect(stream.flush()).toEqual(['Then']);
  });

  it('handles token-by-token streaming identically to whole-text splitting', () => {
    const text = "Hello doctor. It's my tummy, it really hurts. Can you help? ";
    const stream = new SentenceStream();
    const out: string[] = [];
    for (const ch of text) out.push(...stream.push(ch));
    out.push(...stream.flush());
    expect(out).toEqual(['Hello doctor.', "It's my tummy, it really hurts.", 'Can you help?']);
  });
});
