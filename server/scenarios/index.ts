import type { ScenarioSummary } from '../../shared/types.js';
import { HttpError } from '../errors.js';
import { acuteCoronarySyndrome } from './acs.js';
import { appendicitis } from './appendicitis.js';
import { pulmonaryEmbolism } from './pulmonaryEmbolism.js';
import type { ScenarioDefinition } from './types.js';

export const DEFAULT_LIVEAVATAR_ID = '16fa777a-6976-463e-b577-bbfc95c6bfe0';
export const DEFAULT_LIVEAVATAR_VOICE_ID = '9c8b542a-bf5c-4f4c-9011-75c79a274387';
/** HeyGen clips produced by `npx tsx scripts/heygen-clips.ts`. The UI falls back to the portrait if absent. */
export const DEFAULT_LOOP_VIDEO = { idle: '/avatar/idle.mp4', talking: '/avatar/talking.mp4' };

const REGISTRY: ReadonlyMap<string, ScenarioDefinition> = new Map(
  [appendicitis, acuteCoronarySyndrome, pulmonaryEmbolism].map((s) => [s.id, s]),
);

export function listScenarios(): ScenarioDefinition[] {
  return [...REGISTRY.values()];
}

export function getScenario(id: string): ScenarioDefinition | undefined {
  return REGISTRY.get(id);
}

export function requireScenario(id: string): ScenarioDefinition {
  const scenario = REGISTRY.get(id);
  if (!scenario) throw new HttpError(404, 'scenario_not_found', `Unknown scenario "${id}".`);
  return scenario;
}

export function toSummary(s: ScenarioDefinition): ScenarioSummary {
  return {
    id: s.id,
    title: s.title,
    specialty: s.specialty,
    setting: s.setting,
    difficulty: s.difficulty,
    estimatedMinutes: s.estimatedMinutes,
    patient: s.patient,
    presentingComplaint: s.presentingComplaint,
    learningObjectives: s.learningObjectives,
    image: s.avatar.image,
    loopVideo: s.avatar.loopVideo ?? DEFAULT_LOOP_VIDEO,
  };
}

export function liveAvatarConfig(s: ScenarioDefinition): { avatarId: string; voiceId: string } {
  return {
    avatarId: s.avatar.liveAvatarId ?? process.env.KARAI_LIVEAVATAR_ID ?? DEFAULT_LIVEAVATAR_ID,
    voiceId: s.avatar.liveAvatarVoiceId ?? DEFAULT_LIVEAVATAR_VOICE_ID,
  };
}

export type { ScenarioDefinition } from './types.js';
