/** OpenAI TTS "pcm" = 24 kHz, 16-bit signed little-endian, mono. */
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
 * Gapless Web Audio player for raw PCM. Used for audio-only mode when the
 * video avatar is disabled or unavailable (graceful degradation).
 */
export class PcmPlayer {
  private context: AudioContext | null = null;
  private nextStartTime = 0;
  private readonly sources = new Set<AudioBufferSourceNode>();

  constructor(private readonly onActivityChange?: (playing: boolean) => void) {}

  private ensureContext(): AudioContext {
    if (!this.context) this.context = new AudioContext({ sampleRate: PCM_SAMPLE_RATE });
    if (this.context.state === 'suspended') void this.context.resume();
    return this.context;
  }

  /** Unlocks audio on iOS/Safari; call from a user gesture. */
  unlock(): void {
    this.ensureContext();
  }

  play(pcm: ArrayBuffer): void {
    const usable = pcm.byteLength - (pcm.byteLength % 2);
    if (usable <= 0) return;
    const context = this.ensureContext();
    const samples = new Int16Array(pcm, 0, usable / 2);
    const buffer = context.createBuffer(1, samples.length, PCM_SAMPLE_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) channel[i] = samples[i]! / 32768;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const startAt = Math.max(context.currentTime + 0.03, this.nextStartTime);
    source.start(startAt);
    this.nextStartTime = startAt + buffer.duration;

    this.sources.add(source);
    this.onActivityChange?.(true);
    source.onended = () => {
      this.sources.delete(source);
      if (this.sources.size === 0) this.onActivityChange?.(false);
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
    void this.context?.close();
    this.context = null;
  }
}
