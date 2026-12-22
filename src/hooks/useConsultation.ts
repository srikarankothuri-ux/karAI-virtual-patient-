import { useCallback, useRef, useState } from 'react';
import type {
  ChatMessage,
  ClinicalCard,
  ConsultationPhase,
  GuardrailEvent,
  PatientStateView,
  RetrievedChunk,
  ScenarioSummary,
  ToolCallTrace,
} from '../../shared/types';
import { ApiError, api } from '../lib/api';
import { uid } from '../lib/format';

export type TimelineItem =
  | { kind: 'doctor'; id: string; text: string }
  | { kind: 'patient'; id: string; text: string; streaming: boolean }
  | { kind: 'card'; id: string; card: ClinicalCard }
  | { kind: 'notice'; id: string; text: string; tone: 'info' | 'warn' | 'error' };

export interface TurnTelemetry {
  id: string;
  utterance: string;
  startedAt: number;
  sttMs?: number;
  ttftMs?: number | null;
  firstSentenceMs?: number | null;
  llmTotalMs?: number;
  serverTotalMs?: number;
  clientTotalMs?: number;
  firstAudioMs?: number;
  promptTokens?: number;
  completionTokens?: number;
  costUsd?: number;
  retrievalMs?: number;
  query?: string;
  retrieval: RetrievedChunk[];
  tools: ToolCallTrace[];
  guardrails: GuardrailEvent[];
  phaseChange?: { from: ConsultationPhase; to: ConsultationPhase; reason: string };
  error?: string;
  aborted?: boolean;
}

export type ConsultationStatus = 'starting' | 'ready' | 'thinking' | 'error';

interface Options {
  scenario: ScenarioSummary;
  speak: (text: string, turnId: string) => void;
  stopSpeaking: () => void;
  onAccessDenied: () => void;
}

/**
 * Orchestrates a consultation: session lifecycle, streaming agent turns,
 * barge-in interruption, timeline rendering and per-turn telemetry.
 */
export function useConsultation({ scenario, speak, stopSpeaking, onAccessDenied }: Options) {
  const [status, setStatus] = useState<ConsultationStatus>('starting');
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [turns, setTurns] = useState<TurnTelemetry[]>([]);
  const [state, setState] = useState<PatientStateView | null>(null);

  const tokenRef = useRef<string | null>(null);
  const historyRef = useRef<ChatMessage[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const startedRef = useRef(false);

  const pushNotice = useCallback((text: string, tone: 'info' | 'warn' | 'error' = 'info') => {
    setTimeline((items) => [...items, { kind: 'notice', id: uid('notice'), text, tone }]);
  }, []);

  const patchTurn = useCallback((id: string, patch: Partial<TurnTelemetry> | ((t: TurnTelemetry) => Partial<TurnTelemetry>)) => {
    setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t)));
  }, []);

  const start = useCallback(async () => {
    if (startedRef.current) return;
    startedRef.current = true;
    setStatus('starting');
    try {
      const session = await api.createSession(scenario.id);
      tokenRef.current = session.sessionToken;
      setState(session.state);
      historyRef.current = [{ role: 'assistant', content: session.openingLine }];
      const openingId = uid('patient');
      setTimeline([
        { kind: 'notice', id: uid('notice'), text: `${scenario.setting} · ${scenario.patient.name}, ${scenario.patient.age}`, tone: 'info' },
        { kind: 'patient', id: openingId, text: session.openingLine, streaming: false },
      ]);
      speak(session.openingLine, openingId);
      setStatus('ready');
    } catch (error) {
      startedRef.current = false;
      if (error instanceof ApiError && error.code === 'access_code_required') return onAccessDenied();
      setStatus('error');
      pushNotice(error instanceof Error ? error.message : 'Could not start the consultation.', 'error');
    }
  }, [onAccessDenied, pushNotice, scenario, speak]);

  const send = useCallback(
    async (rawText: string, meta: { sttMs?: number } = {}) => {
      const text = rawText.trim();
      if (!text || !tokenRef.current) return;

      // Barge-in: cancel the in-flight turn and silence the patient immediately.
      abortRef.current?.abort();
      stopSpeaking();
      const controller = new AbortController();
      abortRef.current = controller;

      const turnId = uid('turn');
      const patientId = uid('patient');
      const startedAt = performance.now();
      let reply = '';
      let patientCreated = false;

      historyRef.current = [...historyRef.current, { role: 'user', content: text }];
      setTimeline((items) => [...items.map((i) => (i.kind === 'patient' && i.streaming ? { ...i, streaming: false } : i)), { kind: 'doctor', id: uid('doctor'), text }]);
      setTurns((all) => [...all, { id: turnId, utterance: text, startedAt, sttMs: meta.sttMs, retrieval: [], tools: [], guardrails: [] }]);
      setStatus('thinking');

      try {
        for await (const event of api.chat({ scenarioId: scenario.id, sessionToken: tokenRef.current, messages: historyRef.current }, controller.signal)) {
          switch (event.type) {
            case 'sentence': {
              reply = reply ? `${reply} ${event.text}` : event.text;
              const snapshot = reply;
              if (!patientCreated) {
                patientCreated = true;
                setTimeline((items) => [...items, { kind: 'patient', id: patientId, text: snapshot, streaming: true }]);
              } else {
                setTimeline((items) => items.map((i) => (i.id === patientId ? { ...i, text: snapshot } : i)));
              }
              speak(event.text, turnId);
              break;
            }
            case 'clinical_card':
              setTimeline((items) => [...items, { kind: 'card', id: event.card.id, card: event.card }]);
              break;
            case 'retrieval':
              patchTurn(turnId, { retrieval: event.chunks, retrievalMs: event.latencyMs, query: event.query });
              break;
            case 'tool_call':
              patchTurn(turnId, (t) => ({ tools: [...t.tools, event.trace] }));
              break;
            case 'guardrail':
              patchTurn(turnId, (t) => ({ guardrails: [...t.guardrails, event.event] }));
              break;
            case 'phase':
              patchTurn(turnId, { phaseChange: { from: event.from, to: event.to, reason: event.reason } });
              break;
            case 'state':
              tokenRef.current = event.sessionToken;
              setState(event.state);
              break;
            case 'metrics':
              patchTurn(turnId, {
                ttftMs: event.metrics.ttftMs,
                firstSentenceMs: event.metrics.firstSentenceMs,
                llmTotalMs: event.metrics.llmTotalMs,
                serverTotalMs: event.metrics.serverTotalMs,
                promptTokens: event.metrics.promptTokens,
                completionTokens: event.metrics.completionTokens,
                costUsd: event.metrics.costUsd,
              });
              break;
            case 'error':
              patchTurn(turnId, { error: event.message });
              pushNotice(event.message, 'error');
              break;
            case 'done':
            case 'turn_start':
              break;
          }
        }
        patchTurn(turnId, { clientTotalMs: performance.now() - startedAt });
      } catch (error) {
        if (controller.signal.aborted) {
          patchTurn(turnId, { aborted: true });
        } else if (error instanceof ApiError && error.code === 'access_code_required') {
          onAccessDenied();
        } else {
          const message = error instanceof Error ? error.message : 'The patient could not respond.';
          patchTurn(turnId, { error: message });
          pushNotice(message, error instanceof ApiError && error.code === 'session_expired' ? 'warn' : 'error');
        }
      } finally {
        // Keep context coherent even when interrupted mid-reply.
        if (reply) historyRef.current = [...historyRef.current, { role: 'assistant', content: reply }];
        setTimeline((items) => items.map((i) => (i.id === patientId ? { ...i, streaming: false } : i)));
        if (abortRef.current === controller) {
          abortRef.current = null;
          setStatus('ready');
        }
      }
    },
    [onAccessDenied, patchTurn, pushNotice, scenario.id, speak, stopSpeaking],
  );

  const markFirstAudio = useCallback(
    (turnId: string) => {
      setTurns((all) => all.map((t) => (t.id === turnId && t.firstAudioMs === undefined ? { ...t, firstAudioMs: performance.now() - t.startedAt } : t)));
    },
    [],
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    stopSpeaking();
  }, [stopSpeaking]);

  return {
    status,
    timeline,
    turns,
    state,
    start,
    send,
    cancel,
    pushNotice,
    markFirstAudio,
    getHistory: () => historyRef.current,
    getSessionToken: () => tokenRef.current,
  };
}
