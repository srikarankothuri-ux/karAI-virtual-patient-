import { HttpError } from './errors.js';

export const APP_VERSION = '2.0.0';

export const LIMITS = {
  maxMessages: 80,
  maxMessageChars: 1500,
  /** Sliding context window sent to the model (most recent N messages). */
  historyWindow: 24,
  maxTtsChars: 600,
  maxAudioBytes: 4 * 1024 * 1024,
  maxDiagnosisChars: 400,
  maxPlanChars: 1500,
  /** Maximum model <-> tool round trips per turn. */
  maxToolIterations: 3,
  /** Hard cap on spoken sentences per turn (guardrail against monologues). */
  maxSentencesPerTurn: 5,
  retrievalTopK: 4,
  sessionTtlSeconds: 3 * 60 * 60,
} as const;

export interface RateLimitRule {
  capacity: number;
  refillPerMinute: number;
}

export const RATE_LIMITS = {
  session: { capacity: 20, refillPerMinute: 10 },
  chat: { capacity: 30, refillPerMinute: 20 },
  tts: { capacity: 120, refillPerMinute: 80 },
  transcribe: { capacity: 30, refillPerMinute: 20 },
  avatar: { capacity: 6, refillPerMinute: 3 },
  debrief: { capacity: 6, refillPerMinute: 3 },
} satisfies Record<string, RateLimitRule>;

export const models = {
  get chat(): string {
    return process.env.KARAI_CHAT_MODEL || 'gpt-4o-mini';
  },
  get fallbackChat(): string {
    return process.env.KARAI_FALLBACK_CHAT_MODEL || 'gpt-4.1-mini';
  },
  get judge(): string {
    return process.env.KARAI_JUDGE_MODEL || 'gpt-4o-mini';
  },
  embedding: 'text-embedding-3-small',
  tts: 'tts-1',
  stt: 'whisper-1',
};

/** USD per 1M tokens. Used for live cost telemetry and eval reports. */
const PRICING: Record<string, { input: number; output: number }> = {
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4o': { input: 2.5, output: 10 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6 },
  'gpt-4.1': { input: 2, output: 8 },
};

export function estimateCostUsd(model: string, promptTokens: number, completionTokens: number): number {
  const price = PRICING[model] ?? PRICING['gpt-4o-mini']!;
  return (promptTokens * price.input + completionTokens * price.output) / 1_000_000;
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new HttpError(500, 'server_misconfigured', `${name} is not configured on the server.`);
  }
  return value;
}
