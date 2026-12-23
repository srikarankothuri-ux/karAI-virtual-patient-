/**
 * Shared contracts between the browser client, the Vercel API and the eval harness.
 * Every wire format in KarAI is defined here exactly once.
 */

export const CONSULTATION_PHASES = ['greeting', 'history', 'examination', 'assessment', 'closing'] as const;
export type ConsultationPhase = (typeof CONSULTATION_PHASES)[number];

export const PHASE_LABELS: Record<ConsultationPhase, string> = {
  greeting: 'Introduction',
  history: 'History',
  examination: 'Examination',
  assessment: 'Assessment',
  closing: 'Closing',
};

export type Difficulty = 'foundation' | 'core' | 'advanced';

export interface ScenarioSummary {
  id: string;
  title: string;
  specialty: string;
  setting: string;
  difficulty: Difficulty;
  estimatedMinutes: number;
  patient: { name: string; age: number; sex: 'male' | 'female'; occupation: string };
  presentingComplaint: string;
  learningObjectives: string[];
  image: string;
  /** Optional pre-rendered (e.g. HeyGen) idle + talking clips for the zero-cost video avatar. */
  loopVideo?: { idle: string; talking: string };
}

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface VitalSigns {
  heartRate: number;
  systolic: number;
  diastolic: number;
  respiratoryRate: number;
  temperature: number;
  spo2: number;
  painScore: number;
}

export type ResultFlag = 'H' | 'L' | 'N';

export interface LabResult {
  name: string;
  value: string;
  unit?: string;
  reference?: string;
  flag?: ResultFlag;
}

export type ClinicalCard =
  | { kind: 'vitals'; id: string; title: string; vitals: VitalSigns }
  | { kind: 'examination'; id: string; title: string; region: string; findings: string[] }
  | { kind: 'investigation'; id: string; title: string; available: boolean; results?: LabResult[]; report?: string };

export interface RetrievedChunk {
  id: string;
  section: string;
  text: string;
  score: number;
}

export interface ToolCallTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  ok: boolean;
  summary: string;
  durationMs: number;
}

export type GuardrailStage = 'input' | 'output' | 'tool';
export type GuardrailAction = 'blocked' | 'rewritten' | 'flagged' | 'clamped';

export interface GuardrailEvent {
  stage: GuardrailStage;
  rule: string;
  action: GuardrailAction;
  detail: string;
}

export interface RubricItemView {
  id: string;
  label: string;
  covered: boolean;
}

export interface CoverageView {
  covered: number;
  total: number;
  items: RubricItemView[];
}

export interface PatientStateView {
  phase: ConsultationPhase;
  painScore: number;
  anxiety: number;
  turn: number;
  history: CoverageView;
  redFlags: CoverageView;
  examined: string[];
  investigations: string[];
}

export interface TurnMetrics {
  requestId: string;
  model: string;
  /** Time from request start to the first upstream token (text or tool call). */
  ttftMs: number | null;
  /** Time from request start to the first guard-railed sentence leaving the server. */
  firstSentenceMs: number | null;
  llmTotalMs: number;
  retrievalMs: number;
  serverTotalMs: number;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  iterations: number;
  toolCalls: number;
}

export type AgentEvent =
  | { type: 'turn_start'; requestId: string }
  | { type: 'retrieval'; chunks: RetrievedChunk[]; latencyMs: number; query: string }
  | { type: 'phase'; from: ConsultationPhase; to: ConsultationPhase; reason: string }
  | { type: 'tool_call'; trace: ToolCallTrace }
  | { type: 'clinical_card'; card: ClinicalCard }
  | { type: 'sentence'; text: string; index: number }
  | { type: 'guardrail'; event: GuardrailEvent }
  | { type: 'state'; state: PatientStateView; sessionToken: string }
  | { type: 'metrics'; metrics: TurnMetrics }
  | { type: 'error'; code: string; message: string }
  | { type: 'done'; reply: string };

export interface HealthResponse {
  status: 'ok';
  version: string;
  accessCodeRequired: boolean;
  configured: { openai: boolean; liveAvatar: boolean; sessionSecret: boolean };
  models: { chat: string; fallbackChat: string; judge: string; embedding: string };
  infrastructure: {
    rateLimiter: 'upstash-redis' | 'in-memory';
    circuitBreaker: 'closed' | 'open' | 'half_open';
    hybridRag: boolean;
    telemetry: { langfuse: boolean; webhook: boolean };
  };
}

export interface SessionResponse {
  sessionToken: string;
  state: PatientStateView;
  scenario: ScenarioSummary;
  openingLine: string;
}

export interface ChatRequest {
  scenarioId: string;
  sessionToken: string;
  messages: ChatMessage[];
}

export interface AvatarTokenResponse {
  sessionToken: string;
  sessionId: string;
}

export interface DebriefRequest {
  scenarioId: string;
  sessionToken: string;
  messages: ChatMessage[];
  diagnosis: string;
  plan?: string;
}

export type DebriefDomainId = 'data_gathering' | 'clinical_reasoning' | 'communication' | 'patient_safety';

export interface DebriefDomain {
  id: DebriefDomainId;
  label: string;
  score: number; // 1-5
  evidence: string;
}

export interface DebriefReport {
  scenarioId: string;
  overallScore: number; // 0-100
  grade: 'Excellent' | 'Pass' | 'Borderline' | 'Fail';
  domains: DebriefDomain[];
  history: CoverageView;
  redFlags: CoverageView;
  diagnosis: { submitted: string; correct: boolean; expected: string; differentials: string[] };
  strengths: string[];
  improvements: string[];
  summary: string;
  modelAnswer: string;
  keyFindings: string[];
  generatedBy: 'llm' | 'deterministic';
  turns: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
