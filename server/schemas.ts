import { z } from 'zod';
import { LIMITS } from './config.js';

export const MessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(LIMITS.maxMessageChars),
});

export const ScenarioIdSchema = z.string().min(1).max(64).regex(/^[a-z0-9-]+$/);
export const SessionTokenSchema = z.string().min(20).max(16_384);

export const SessionRequestSchema = z.object({ scenarioId: ScenarioIdSchema });

export const ChatRequestSchema = z.object({
  scenarioId: ScenarioIdSchema,
  sessionToken: SessionTokenSchema,
  messages: z.array(MessageSchema).min(1).max(LIMITS.maxMessages),
});

export const TtsRequestSchema = z.object({
  scenarioId: ScenarioIdSchema,
  text: z.string().trim().min(1).max(LIMITS.maxTtsChars),
});

export const AvatarTokenRequestSchema = z.object({ scenarioId: ScenarioIdSchema });

export const DebriefRequestSchema = z.object({
  scenarioId: ScenarioIdSchema,
  sessionToken: SessionTokenSchema,
  messages: z.array(MessageSchema).max(LIMITS.maxMessages),
  diagnosis: z.string().trim().max(LIMITS.maxDiagnosisChars).default(''),
  plan: z.string().trim().max(LIMITS.maxPlanChars).optional().default(''),
});
