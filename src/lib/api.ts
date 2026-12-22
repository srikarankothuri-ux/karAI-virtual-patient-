import { readSseData } from '../../shared/sse';
import type {
  AgentEvent,
  ApiErrorBody,
  AvatarTokenResponse,
  ChatRequest,
  DebriefReport,
  DebriefRequest,
  HealthResponse,
  ScenarioSummary,
  SessionResponse,
} from '../../shared/types';

const ACCESS_STORAGE_KEY = 'karai.accessCode';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getAccessCode(): string {
  return sessionStorage.getItem(ACCESS_STORAGE_KEY) ?? '';
}

export function setAccessCode(code: string): void {
  if (code) sessionStorage.setItem(ACCESS_STORAGE_KEY, code);
  else sessionStorage.removeItem(ACCESS_STORAGE_KEY);
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const code = getAccessCode();
  if (code) headers.set('x-karai-access', code);

  const response = await fetch(path, { ...init, headers });
  if (!response.ok) {
    let code = 'http_error';
    let message = `Request failed (${response.status}).`;
    try {
      const body = (await response.json()) as ApiErrorBody;
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(response.status, code, message, response.headers.get('x-request-id') ?? undefined);
  }
  return response;
}

const postJson = (path: string, body: unknown, signal?: AbortSignal) =>
  request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });

export const api = {
  health: async (): Promise<HealthResponse> => (await request('/api/health')).json(),

  scenarios: async (): Promise<ScenarioSummary[]> => ((await (await request('/api/scenarios')).json()) as { scenarios: ScenarioSummary[] }).scenarios,

  createSession: async (scenarioId: string): Promise<SessionResponse> => (await postJson('/api/session', { scenarioId })).json(),

  async *chat(body: ChatRequest, signal?: AbortSignal): AsyncGenerator<AgentEvent> {
    const response = await postJson('/api/chat', body, signal);
    if (!response.body) throw new ApiError(502, 'empty_stream', 'The server returned an empty stream.');
    for await (const data of readSseData(response.body)) {
      yield JSON.parse(data) as AgentEvent;
    }
  },

  tts: async (scenarioId: string, text: string, signal?: AbortSignal): Promise<ArrayBuffer> =>
    (await postJson('/api/tts', { scenarioId, text }, signal)).arrayBuffer(),

  transcribe: async (audio: Blob): Promise<string> => {
    const form = new FormData();
    const extension = audio.type.includes('mp4') ? 'mp4' : audio.type.includes('ogg') ? 'ogg' : 'webm';
    form.append('file', audio, `recording.${extension}`);
    const response = await request('/api/transcribe', { method: 'POST', body: form });
    return ((await response.json()) as { text: string }).text;
  },

  avatarToken: async (scenarioId: string): Promise<AvatarTokenResponse> => (await postJson('/api/avatar-token', { scenarioId })).json(),

  debrief: async (body: DebriefRequest): Promise<DebriefReport> => (await postJson('/api/debrief', body)).json(),
};
