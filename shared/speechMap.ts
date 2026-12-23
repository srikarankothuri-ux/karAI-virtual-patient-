export interface SpeechSegment {
  start: number;
  end: number;
}

export interface ClipSpeechMap {
  segments: SpeechSegment[];
  /** If `t` falls inside a silent gap in the talking clip, returns the start of the next voiced segment. */
  ensureVoicedTime(t: number, randomize?: boolean): number;
}

/**
 * Analyses a mono PCM waveform (50 ms windows) to locate contiguous voiced intervals
 * and exclude >= 150 ms pauses, so a looping talking video never sits on closed lips
 * while TTS audio is actively playing.
 */
export function buildSpeechMapFromSamples(samples: Float32Array, sampleRate: number): ClipSpeechMap {
  const windowSamples = Math.max(1, Math.floor(sampleRate * 0.05)); // 50 ms
  const windowCount = Math.floor(samples.length / windowSamples);
  const voiced: boolean[] = new Array(windowCount).fill(false);

  for (let w = 0; w < windowCount; w++) {
    const offset = w * windowSamples;
    let sumSq = 0;
    for (let i = 0; i < windowSamples; i++) {
      const s = samples[offset + i]!;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / windowSamples);
    voiced[w] = rms >= 0.016;
  }

  // Bridge brief 1–2 window (50–100 ms) stop-consonant dips inside words.
  for (let w = 1; w < windowCount - 1; w++) {
    if (!voiced[w] && voiced[w - 1] && (voiced[w + 1] || (w + 2 < windowCount && voiced[w + 2]))) {
      voiced[w] = true;
    }
  }

  const raw: SpeechSegment[] = [];
  let segStart = -1;
  for (let w = 0; w <= windowCount; w++) {
    if (w < windowCount && voiced[w]) {
      if (segStart < 0) segStart = w * 0.05;
    } else if (segStart >= 0) {
      const segEnd = w * 0.05;
      if (segEnd - segStart >= 0.3) {
        raw.push({ start: Number(segStart.toFixed(3)), end: Number(segEnd.toFixed(3)) });
      }
      segStart = -1;
    }
  }

  const totalDuration = samples.length / Math.max(1, sampleRate);
  const segments = raw.length > 0 ? raw : [{ start: 0.5, end: Math.max(1.0, totalDuration - 0.5) }];

  return {
    segments,
    ensureVoicedTime(t: number, randomize = false): number {
      if (randomize) {
        const pick = segments[Math.floor(Math.random() * segments.length)]!;
        const span = Math.max(0, pick.end - pick.start - 0.35);
        return pick.start + Math.random() * span;
      }
      for (const seg of segments) {
        if (t >= seg.start && t < seg.end - 0.04) return t;
        if (t < seg.start) return seg.start;
      }
      return segments[0]!.start;
    },
  };
}
