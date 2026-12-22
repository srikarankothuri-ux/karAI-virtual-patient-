import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';

export type VoiceState = 'idle' | 'listening' | 'transcribing';
export type VoiceMode = 'browser' | 'whisper';

interface VoiceInputOptions {
  onTranscript: (text: string, meta: { sttMs: number; mode: VoiceMode }) => void;
  onNotice?: (message: string) => void;
  onSpeechStart?: () => void;
}

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | undefined {
  return window.SpeechRecognition ?? window.webkitSpeechRecognition;
}

function pickMimeType(): string | undefined {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return candidates.find((t) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t));
}

/**
 * Dual-mode speech input: browser Web Speech API (fast, free) with automatic
 * failover to server-side Whisper on network errors or unsupported browsers.
 */
export function useVoiceInput({ onTranscript, onNotice, onSpeechStart }: VoiceInputOptions) {
  const [state, setState] = useState<VoiceState>('idle');
  const [mode, setMode] = useState<VoiceMode>(() => (getRecognitionCtor() ? 'browser' : 'whisper'));

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const speechEndRef = useRef<number>(0);
  const handlersRef = useRef({ onTranscript, onNotice, onSpeechStart });
  handlersRef.current = { onTranscript, onNotice, onSpeechStart };

  const releaseStream = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startWhisper = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      streamRef.current = stream;
      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
      recorder.onstop = async () => {
        releaseStream();
        if (chunks.length === 0) {
          setState('idle');
          return;
        }
        setState('transcribing');
        const started = performance.now();
        try {
          const text = await api.transcribe(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }));
          setState('idle');
          if (text) handlersRef.current.onTranscript(text, { sttMs: performance.now() - started, mode: 'whisper' });
          else handlersRef.current.onNotice?.('No speech detected. Tap the mic and try again.');
        } catch (error) {
          setState('idle');
          handlersRef.current.onNotice?.(error instanceof Error ? error.message : 'Transcription failed.');
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setState('listening');
      handlersRef.current.onSpeechStart?.();
    } catch {
      releaseStream();
      setState('idle');
      handlersRef.current.onNotice?.('Microphone access was denied. Allow mic permission in your browser settings.');
    }
  }, []);

  const startBrowser = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setMode('whisper');
      void startWhisper();
      return;
    }
    const recognition = new Ctor();
    recognition.lang = 'en-GB';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => {
      setState('listening');
      handlersRef.current.onSpeechStart?.();
    };
    recognition.onspeechend = () => {
      speechEndRef.current = performance.now();
    };
    recognition.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript?.trim() ?? '';
      const sttMs = speechEndRef.current ? performance.now() - speechEndRef.current : 0;
      if (text) handlersRef.current.onTranscript(text, { sttMs, mode: 'browser' });
    };
    recognition.onerror = (event) => {
      setState('idle');
      if (event.error === 'network' || event.error === 'service-not-allowed') {
        setMode('whisper');
        handlersRef.current.onNotice?.('Browser speech service unavailable – switched to Whisper. Tap the mic again.');
      } else if (event.error === 'not-allowed') {
        handlersRef.current.onNotice?.('Microphone access was denied. Allow mic permission in your browser settings.');
      } else if (event.error === 'no-speech') {
        handlersRef.current.onNotice?.('No speech detected. Tap the mic and speak clearly.');
      } else if (event.error !== 'aborted') {
        handlersRef.current.onNotice?.(`Speech recognition error: ${event.error}`);
      }
    };
    recognition.onend = () => setState((s) => (s === 'listening' ? 'idle' : s));
    recognitionRef.current = recognition;
    speechEndRef.current = 0;
    try {
      recognition.start();
    } catch {
      setState('idle');
    }
  }, [startWhisper]);

  const start = useCallback(() => (mode === 'browser' ? startBrowser() : void startWhisper()), [mode, startBrowser, startWhisper]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }, []);

  const toggle = useCallback(() => (state === 'listening' ? stop() : state === 'idle' ? start() : undefined), [start, state, stop]);

  useEffect(
    () => () => {
      recognitionRef.current?.abort();
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      releaseStream();
    },
    [],
  );

  return { state, mode, start, stop, toggle };
}
