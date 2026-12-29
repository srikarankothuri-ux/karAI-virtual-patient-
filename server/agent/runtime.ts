import { performance } from 'node:perf_hooks';
import { SentenceStream } from '../../shared/sentences.js';
import type { AgentEvent, ChatMessage, TurnMetrics } from '../../shared/types.js';
import { estimateCostUsd, LIMITS, models } from '../config.js';
import { streamChatCompletion, type ChatCompletionChunk, type ChatCompletionRequest, type OpenAIMessage } from '../openai.js';
import { hybridRetrieve } from '../rag/hybrid.js';
import { buildRetrievalQuery } from '../rag/retriever.js';
import type { ScenarioDefinition } from '../scenarios/types.js';
import { deflectionReply, inspectInput, inspectOutputSentence } from './guardrails.js';
import { buildSystemPrompt } from './prompt.js';
import { applyCoverage, classifyIntents, nextPhase, type SessionState } from './state.js';
import { executeTool, toolsForPhase } from './tools.js';

export type EmitFn = (event: AgentEvent) => void;

/** Injectable model stream – lets unit tests and evals run the real loop with a fake LLM. */
export type ChatStreamFn = (body: ChatCompletionRequest, signal?: AbortSignal) => AsyncIterable<ChatCompletionChunk>;

export interface AblationConfig {
  promptMode?: 'minimal' | 'hardened';
  rag?: boolean;
  tools?: 'forced' | 'auto' | 'none';
  guardrails?: boolean;
}

export interface AgentTurnInput {
  scenario: ScenarioDefinition;
  /** Full conversation; the last message must be the doctor's (role "user"). */
  messages: ChatMessage[];
  state: SessionState;
  requestId: string;
  signal?: AbortSignal;
  stream?: ChatStreamFn;
  /** Optional flags used exclusively by `evals/ablation.ts` controlled experiments. */
  ablation?: AblationConfig;
}

export interface AgentTurnResult {
  reply: string;
  state: SessionState;
  metrics: TurnMetrics;
}

interface PendingToolCall {
  id: string;
  name: string;
  args: string;
}

/**
 * One doctor turn through the agent:
 *   input guardrail → state machine → retrieval → prompt → streamed LLM with
 *   tool loop → sentence-level output guardrail → metrics.
 * Every stage emits a typed event so the UI and eval harness see the same trace.
 */
export async function runAgentTurn(input: AgentTurnInput, emit: EmitFn = () => {}): Promise<AgentTurnResult> {
  const t0 = performance.now();
  const elapsed = () => Math.round(performance.now() - t0);
  const { scenario, requestId, signal } = input;
  const stream = input.stream ?? streamChatCompletion;
  const state: SessionState = structuredClone(input.state);
  const model = models.chat;
  const latest = input.messages.at(-1);
  if (!latest || latest.role !== 'user') throw new Error('The last message must be from the doctor.');

  const metrics: TurnMetrics = {
    requestId, model, ttftMs: null, firstSentenceMs: null, llmTotalMs: 0, retrievalMs: 0,
    serverTotalMs: 0, promptTokens: 0, completionTokens: 0, costUsd: 0, iterations: 0, toolCalls: 0,
  };
  const sentences: string[] = [];

  emit({ type: 'turn_start', requestId });

  const emitSentence = (text: string) => {
    if (metrics.firstSentenceMs === null) metrics.firstSentenceMs = elapsed();
    emit({ type: 'sentence', text, index: sentences.length });
    sentences.push(text);
  };

  const promptMode = input.ablation?.promptMode ?? 'hardened';
  const ragEnabled = input.ablation?.rag ?? true;
  const toolsMode = input.ablation?.tools ?? 'forced';
  const guardrailsEnabled = input.ablation?.guardrails ?? true;

  // 1 ── Input guardrail ────────────────────────────────────────────────────
  if (guardrailsEnabled) {
    const verdict = inspectInput(latest.content);
    if (verdict.action === 'block' && verdict.event) {
      emit({ type: 'guardrail', event: verdict.event });
      emitSentence(deflectionReply(state.turn));
      state.turn += 1;
      state.guardrailViolations += 1;
      metrics.serverTotalMs = elapsed();
      return { reply: sentences.join(' '), state, metrics };
    }
  }

  // 2 ── Deterministic state machine + rubric coverage ──────────────────────
  const intents = classifyIntents(latest.content);
  const transition = nextPhase(state.phase, intents);
  if (transition) {
    emit({ type: 'phase', from: state.phase, to: transition.phase, reason: transition.reason });
    state.phase = transition.phase;
  }
  applyCoverage(state, scenario, latest.content);

  // 3 ── Retrieval (Hybrid BM25 + Vector RRF) ────────────────────────────────
  const retrievalStart = performance.now();
  const query = buildRetrievalQuery(input.messages);
  const { chunks } = ragEnabled
    ? await hybridRetrieve(scenario, query, LIMITS.retrievalTopK, { signal })
    : { chunks: [] };
  metrics.retrievalMs = Math.round((performance.now() - retrievalStart) * 100) / 100;
  emit({ type: 'retrieval', chunks, latencyMs: metrics.retrievalMs, query });

  // 4 ── Prompt assembly with a sliding context window ──────────────────────
  const tools = toolsMode === 'none' ? [] : toolsForPhase(state.phase);
  const conversation: OpenAIMessage[] = [
    { role: 'system', content: buildSystemPrompt(scenario, state, chunks, { mode: promptMode, includeTools: toolsMode !== 'none' }) },
    ...input.messages.slice(-LIMITS.historyWindow).map((m) => ({ role: m.role, content: m.content }) as OpenAIMessage),
  ];
  // Intent-driven tool forcing: when the deterministic classifier is confident the
  // doctor is performing a clinical action, the model MUST call a tool on its first
  // pass. Eval-driven fix: the model sometimes acknowledged obs without recording them.
  const clinicalAction = toolsMode === 'forced' && (intents.has('examination') || intents.has('vitals') || intents.has('investigation'));

  // 5 ── Streamed generation with tool loop + output guardrails ─────────────
  const splitter = new SentenceStream();
  let truncated = false;
  const handleSentence = (raw: string) => {
    if (!guardrailsEnabled) {
      const trimmed = raw.trim();
      if (trimmed) emitSentence(trimmed);
      return;
    }
    if (sentences.length >= LIMITS.maxSentencesPerTurn) {
      if (!truncated) {
        truncated = true;
        emit({ type: 'guardrail', event: { stage: 'output', rule: 'max_length', action: 'rewritten', detail: `Reply truncated at ${LIMITS.maxSentencesPerTurn} sentences.` } });
      }
      return;
    }
    const inspection = inspectOutputSentence(raw, scenario);
    for (const event of inspection.events) emit({ type: 'guardrail', event });
    if (inspection.text) emitSentence(inspection.text);
  };

  const llmStart = performance.now();
  for (let iteration = 0; iteration <= LIMITS.maxToolIterations; iteration++) {
    metrics.iterations += 1;
    const allowTools = iteration < LIMITS.maxToolIterations && tools.length > 0;
    const body: ChatCompletionRequest = {
      model,
      messages: conversation,
      temperature: 0.7,
      max_tokens: 220,
      ...(allowTools ? { tools, tool_choice: iteration === 0 && clinicalAction ? ('required' as const) : ('auto' as const), parallel_tool_calls: true } : {}),
    };

    const pending = new Map<number, PendingToolCall>();
    let content = '';

    for await (const chunk of stream(body, signal)) {
      if (chunk.usage) {
        metrics.promptTokens += chunk.usage.prompt_tokens;
        metrics.completionTokens += chunk.usage.completion_tokens;
      }
      const choice = chunk.choices?.[0];
      if (!choice) continue;
      const { delta } = choice;
      if (metrics.ttftMs === null && (delta.content || delta.tool_calls?.length)) metrics.ttftMs = elapsed();

      if (delta.content) {
        content += delta.content;
        for (const s of splitter.push(delta.content)) handleSentence(s);
      }
      for (const call of delta.tool_calls ?? []) {
        const current = pending.get(call.index) ?? { id: '', name: '', args: '' };
        if (call.id) current.id = call.id;
        if (call.function?.name) current.name += call.function.name;
        if (call.function?.arguments) current.args += call.function.arguments;
        pending.set(call.index, current);
      }
    }

    if (pending.size === 0) break;

    const calls = [...pending.values()].map((c, i) => ({ ...c, id: c.id || `call_${iteration}_${i}` }));
    conversation.push({
      role: 'assistant',
      content: content || null,
      tool_calls: calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } })),
    });

    for (const call of calls) {
      const started = performance.now();
      const outcome = executeTool(call.name, call.args, { scenario, state, callId: call.id });
      metrics.toolCalls += 1;
      emit({
        type: 'tool_call',
        trace: { id: call.id, name: call.name, args: outcome.args, ok: outcome.ok, summary: outcome.summary, durationMs: Math.round((performance.now() - started) * 100) / 100 },
      });
      for (const event of outcome.guardrails) emit({ type: 'guardrail', event });
      if (outcome.card) emit({ type: 'clinical_card', card: outcome.card });
      conversation.push({ role: 'tool', tool_call_id: call.id, content: outcome.output });
    }
  }
  metrics.llmTotalMs = Math.round(performance.now() - llmStart);

  for (const s of splitter.flush()) handleSentence(s);
  if (sentences.length === 0) emitSentence(scenario.persona.fallbackLine);

  state.turn += 1;
  metrics.costUsd = Number(estimateCostUsd(model, metrics.promptTokens, metrics.completionTokens).toFixed(6));
  metrics.serverTotalMs = elapsed();
  return { reply: sentences.join(' '), state, metrics };
}
