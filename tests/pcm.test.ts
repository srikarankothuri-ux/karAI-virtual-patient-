import { describe, expect, it } from 'vitest';
import { buildSpeechMapFromSamples } from '../shared/speechMap';

describe('buildSpeechMapFromSamples', () => {
  it('identifies voiced intervals and skips internal silent pauses', () => {
    const sr = 1000;
    // 0.0–0.4s silence, 0.4–1.0s speech, 1.0–1.5s silence, 1.5–2.2s speech, 2.2–2.6s silence
    const samples = new Float32Array(sr * 2.6);
    for (let i = Math.floor(0.4 * sr); i < Math.floor(1.0 * sr); i++) samples[i] = 0.12;
    for (let i = Math.floor(1.5 * sr); i < Math.floor(2.2 * sr); i++) samples[i] = 0.15;

    const map = buildSpeechMapFromSamples(samples, sr);
    expect(map.segments).toHaveLength(2);
    expect(map.segments[0]!.start).toBeCloseTo(0.4, 2);
    expect(map.segments[0]!.end).toBeCloseTo(1.0, 2);
    expect(map.segments[1]!.start).toBeCloseTo(1.5, 2);

    // Silence before first segment jumps to 0.4s
    expect(map.ensureVoicedTime(0.1)).toBeCloseTo(0.4, 2);
    // Mid-speech time stays untouched
    expect(map.ensureVoicedTime(0.65)).toBeCloseTo(0.65, 2);
    // Hitting the 1.0–1.5s internal pause jumps immediately to 1.5s
    expect(map.ensureVoicedTime(1.1)).toBeCloseTo(1.5, 2);
    // Past the end wraps back to first voiced segment
    expect(map.ensureVoicedTime(2.4)).toBeCloseTo(0.4, 2);
  });

  it('bridges brief 50ms stop-consonant dips inside a word', () => {
    const sr = 1000;
    const samples = new Float32Array(sr * 1.0);
    for (let i = 100; i < 800; i++) samples[i] = 0.1;
    // 50ms dip at 400..450ms
    for (let i = 400; i < 450; i++) samples[i] = 0;

    const map = buildSpeechMapFromSamples(samples, sr);
    expect(map.segments).toHaveLength(1);
    expect(map.segments[0]!.start).toBeCloseTo(0.1, 2);
    expect(map.segments[0]!.end).toBeCloseTo(0.8, 2);
  });
});
