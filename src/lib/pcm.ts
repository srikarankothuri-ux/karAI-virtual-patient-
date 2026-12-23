/** OpenAI TTS "pcm" = 24 kHz, 16-bit signed little-endian, mono. */
import { buildSpeechMapFromSamples, type ClipSpeechMap } from '../../shared/speechMap';

export type { ClipSpeechMap };
export const PCM_SAMPLE_RATE = 24_000;

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/**
 * Gapless Web Audio player for raw PCM with real-time RMS amplitude metering.
 * Exposes `getLevel()` (0..1) from an AnalyserNode directly upstream of
 * `destination` so video lip movement tracks actual speaker output frame-by-frame.
 */
export class PcmPlayer {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly samples = new Float32Array(512);
  private nextStartTime = 0;
  private readonly sources = new Set<AudioBufferSourceNode>();

  constructor(private readonly onActivityChange?: (playing: boolean) => void) {}

  private ensureContext(): { context: AudioContext; analyser: AnalyserNode } {
    if (!this.context) {
      this.context = new AudioContext({ sampleRate: PCM_SAMPLE_RATE });
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.25;
      this.analyser.connect(this.context.destination);
    }
    if (this.context.state === 'suspended') void this.context.resume();
    return { context: this.context, analyser: this.analyser! };
  }

  /** Unlocks audio on iOS/Safari; call from a user gesture. */
  unlock(): void {
    this.ensureContext();
  }

  /** Instantaneous normalized voice level (0..1) currently playing at the speakers. */
  getLevel(): number {
    if (!this.analyser || !this.context || this.context.state !== 'running' || this.sources.size === 0) {
      return 0;
    }
    this.analyser.getFloatTimeDomainData(this.samples);
    let sumSq = 0;
    for (let i = 0; i < this.samples.length; i++) {
      const s = this.samples[i]!;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / this.samples.length);
    // Typical speech RMS sits around 0.03–0.22; map cleanly into 0..1 with noise floor.
    if (rms < 0.008) return 0;
    return Math.min(1, rms * 5.5);
  }

  play(pcm: ArrayBuffer): void {
    const usable = pcm.byteLength - (pcm.byteLength % 2);
    if (usable <= 0) return;
    const { context, analyser } = this.ensureContext();
    const int16 = new Int16Array(pcm, 0, usable / 2);
    const buffer = context.createBuffer(1, int16.length, PCM_SAMPLE_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < int16.length; i++) channel[i] = int16[i]! / 32768;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(analyser);
    const startAt = Math.max(context.currentTime + 0.02, this.nextStartTime);
    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.sources.add(source);
    this.onActivityChange?.(true);
    source.onended = () => {
      this.sources.delete(source);
      if (this.sources.size === 0) {
        this.nextStartTime = 0;
        this.onActivityChange?.(false);
      }
    };
  }

  stop(): void {
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
    this.sources.clear();
    this.nextStartTime = 0;
    this.onActivityChange?.(false);
  }

  dispose(): void {
    this.stop();
    this.analyser?.disconnect();
    this.analyser = null;
    void this.context?.close();
    this.context = null;
  }
}

const speechMapCache = new Map<string, Promise<ClipSpeechMap | null>>();

/** Decodes the embedded audio track of a talking MP4 clip once to map its voiced intervals. */
export function loadVideoSpeechMap(url: string): Promise<ClipSpeechMap | null> {
  const cached = speechMapCache.get(url);
  if (cached) return cached;

  const job = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      const ctx = new OfflineAudioContext(1, 1, PCM_SAMPLE_RATE);
      const decoded = await ctx.decodeAudioData(buf);
      return buildSpeechMapFromSamples(decoded.getChannelData(0), decoded.sampleRate);
    } catch {
      return null;
    }
  })();

  speechMapCache.set(url, job);
  return job;
}
