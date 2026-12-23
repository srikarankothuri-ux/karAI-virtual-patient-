import { HttpError, isAbortError } from './errors.js';
import { models, requireEnv } from './config.js';
import { CircuitBreaker, isTransientStatus, sleepMs } from './resilience.js';
import { readSseData } from '../shared/sse.js';

const OPENAI_BASE_URL = 'https://api.openai.com/v1';

export const primaryChatCircuit = new CircuitBreaker(4, 30_000);

export interface ChatToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export type OpenAIMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ChatToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export interface ToolDefinition {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown>; strict?: boolean };
}

export interface ChatCompletionChunk {
  choices?: Array<{
    index: number;
    delta: {
      content?: string | null;
      tool_calls?: Array<{ index: number; id?: string; type?: 'function'; function?: { name?: string; arguments?: string } }>;
    };
    finish_reason: string | null;
  }>;
  usage?: { prompt_tokens: number; completion_tokens: number } | null;
}

export interface ChatCompletionRequest {
  model: string;
  messages: OpenAIMessage[];
  temperature?: number;
  max_tokens?: number;
  tools?: ToolDefinition[];
  tool_choice?: 'auto' | 'none' | 'required';
  parallel_tool_calls?: boolean;
  response_format?: Record<string, unknown>;
}

function withTimeout(timeoutMs: number, external?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return external ? AbortSignal.any([timeout, external]) : timeout;
}

export async function openaiRequest(
  path: string,
  init: { body: string | FormData; headers?: Record<string, string>; signal?: AbortSignal; timeoutMs?: number; retries?: number },
): Promise<Response> {
  const apiKey = requireEnv('OPENAI_API_KEY');
  const maxRetries = init.retries ?? 1;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${OPENAI_BASE_URL}${path}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, ...init.headers },
        body: init.body,
        signal: withTimeout(init.timeoutMs ?? 30_000, init.signal),
      });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      if (attempt < maxRetries) {
        await sleepMs(180 * (attempt + 1), init.signal);
        continue;
      }
      if (isAbortError(error)) throw new HttpError(504, 'upstream_timeout', 'The AI provider took too long to respond.');
      throw new HttpError(502, 'upstream_unavailable', 'The AI provider could not be reached.', { internal: String(error) });
    }

    if (response.ok) return response;

    if (isTransientStatus(response.status) && attempt < maxRetries) {
      await sleepMs(200 * (attempt + 1), init.signal);
      continue;
    }

    const detail = (await response.text().catch(() => '')).slice(0, 600);
    const rateLimited = response.status === 429;
    throw new HttpError(
      rateLimited ? 429 : 502,
      rateLimited ? 'upstream_rate_limited' : 'upstream_error',
      rateLimited ? 'The AI provider is rate limiting requests. Please retry shortly.' : `The AI provider returned an error (${response.status}).`,
      { internal: { upstreamStatus: response.status, detail } },
    );
  }

  throw new HttpError(502, 'upstream_error', 'The AI provider failed after retries.');
}

export async function* streamChatCompletion(body: ChatCompletionRequest, signal?: AbortSignal): AsyncGenerator<ChatCompletionChunk> {
  const useFallbackFirst = !primaryChatCircuit.canAttempt();
  const primaryModel = body.model;
  const fallbackModel = models.fallbackChat;
  const candidates =
    fallbackModel && fallbackModel !== primaryModel
      ? useFallbackFirst
        ? [fallbackModel, primaryModel]
        : [primaryModel, fallbackModel]
      : [primaryModel];

  let response: Response | null = null;
  let lastError: unknown;

  for (const model of candidates) {
    try {
      response = await openaiRequest('/chat/completions', {
        body: JSON.stringify({ ...body, model, stream: true, stream_options: { include_usage: true } }),
        headers: { 'Content-Type': 'application/json' },
        signal,
        timeoutMs: 28_000,
        retries: 1,
      });
      if (model === primaryModel) primaryChatCircuit.recordSuccess();
      break;
    } catch (error) {
      lastError = error;
      if (signal?.aborted) throw error;
      if (model === primaryModel) primaryChatCircuit.recordFailure();
    }
  }

  if (!response?.body) {
    throw lastError instanceof Error ? lastError : new HttpError(502, 'upstream_error', 'The AI provider returned an empty stream.');
  }

  for await (const data of readSseData(response.body)) {
    try {
      yield JSON.parse(data) as ChatCompletionChunk;
    } catch {
      // A malformed keep-alive or partial frame is not fatal; skip it.
    }
  }
}

export async function createChatCompletion(
  body: ChatCompletionRequest,
  signal?: AbortSignal,
): Promise<{ content: string; usage: { prompt_tokens: number; completion_tokens: number } | null }> {
  const response = await openaiRequest('/chat/completions', {
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
    signal,
    timeoutMs: 28_000,
  });
  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
    usage?: { prompt_tokens: number; completion_tokens: number };
  };
  return { content: payload.choices?.[0]?.message?.content ?? '', usage: payload.usage ?? null };
}

export async function createEmbeddings(
  texts: string[],
  signal?: AbortSignal,
  timeoutMs = 1200,
): Promise<number[][]> {
  const response = await openaiRequest('/embeddings', {
    body: JSON.stringify({ model: models.embedding, input: texts }),
    headers: { 'Content-Type': 'application/json' },
    signal,
    timeoutMs,
    retries: 0,
  });
  const payload = (await response.json()) as {
    data?: Array<{ index: number; embedding: number[] }>;
  };
  return (payload.data ?? [])
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);
}
