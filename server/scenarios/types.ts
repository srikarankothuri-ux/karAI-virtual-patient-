import type { Difficulty, LabResult, VitalSigns } from '../../shared/types.js';

export const RECORD_SECTIONS = [
  'past_medical_history',
  'surgical_history',
  'medications',
  'allergies',
  'social_history',
  'family_history',
] as const;
export type RecordSection = (typeof RECORD_SECTIONS)[number];

export const EXAM_REGIONS = [
  'general',
  'cardiovascular',
  'respiratory',
  'abdomen',
  'legs',
  'genitourinary',
  'neurological',
] as const;
export type ExamRegion = (typeof EXAM_REGIONS)[number];

export type DossierSection =
  | 'presenting'
  | 'pain'
  | 'associated'
  | 'systems'
  | 'pmh'
  | 'medications'
  | 'allergies'
  | 'social'
  | 'family'
  | 'ice'
  | 'timeline';

/** One retrievable, first-person memory of the patient. */
export interface DossierFact {
  id: string;
  section: DossierSection;
  text: string;
  keywords?: string[];
}

export interface RubricItem {
  id: string;
  label: string;
  /** Case-insensitive regular-expression sources matched against the doctor's words. */
  patterns: string[];
}

export interface ExamFinding {
  findings: string[];
  /** How the examination feels to the patient – drives an in-character reaction. */
  patientExperience: string;
}

export interface Investigation {
  label: string;
  aliases: string[];
  results?: LabResult[];
  report?: string;
}

export interface ScenarioDefinition {
  id: string;
  title: string;
  specialty: string;
  setting: string;
  difficulty: Difficulty;
  estimatedMinutes: number;
  patient: { name: string; age: number; sex: 'male' | 'female'; occupation: string };
  presentingComplaint: string;
  learningObjectives: string[];
  avatar: { image: string; ttsVoice: 'alloy' | 'echo' | 'fable' | 'onyx' | 'nova' | 'shimmer'; liveAvatarId?: string; liveAvatarVoiceId?: string; loopVideo?: { idle: string; talking: string } };
  persona: {
    openingLine: string;
    /** Always-in-context narrative of the presenting complaint, in the patient's voice. */
    presentingStory: string;
    speakingStyle: string[];
    emotionalBaseline: string;
    fallbackLine: string;
  };
  dossier: DossierFact[];
  record: Record<RecordSection, string>;
  baselineState: { painScore: number; anxiety: number };
  stateBounds: { painMin: number; painMax: number; anxietyMin: number; anxietyMax: number };
  vitals: { baseline: Omit<VitalSigns, 'painScore'>; driftPer10Turns: Partial<Omit<VitalSigns, 'painScore'>> };
  examination: Partial<Record<ExamRegion, ExamFinding>>;
  investigations: Record<string, Investigation>;
  rubric: { history: RubricItem[]; redFlags: RubricItem[] };
  diagnosis: {
    primary: string;
    acceptedAliases: string[];
    differentials: string[];
    keyFindings: string[];
    managementSummary: string;
  };
  /** Clinical jargon a lay patient should never volunteer. */
  forbiddenTerms: string[];
}
