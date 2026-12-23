import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { PcmPlayer } from '../lib/pcm';

interface SpeechOutputOptions {
  scenarioId: string;
  speakViaAvatar: (pcm: ArrayBuffer) => boolean;
  interruptAvatar: () => void;
  onFirstAudio?: (turnId: string) => void;
}

/**
 * Sentence-level TTS pipeline.
 * - Every sentence's TTS request starts immediately (parallel prefetch).
 * - Playback is strictly ordered through a promise chain, fixing v1's bug where
 *   a short later sentence could finish synthesising first and play out of order.
 * - Routes audio to the lip-synced avatar when connected, otherwise to Web Audio.
 * - A generation counter makes interruption instant and drops stale audio.
 */
export function useSpeechOutput({ scenarioId, speakViaAvatar, interruptAvatar, onFirstAudio }: SpeechOutputOptions) {
  const [localPlaying, setLocalPlaying] = useState(false);
  const playerRef = useRef<PcmPlayer | null>(null);
  const generationRef = useRef(0);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const abortRef = useRef<AbortController>(new AbortController());
  const firstAudioSentRef = useRef(new Set<string>());

  const optionsRef = useRef({ speakViaAvatar, interruptAvatar, onFirstAudio, scenarioId });
  optionsRef.current = { speakViaAvatar, interruptAvatar, onFirstAudio, scenarioId };

  const player = useCallback(() => {
    if (!playerRef.current) playerRef.current = new PcmPlayer(setLocalPlaying);
    return playerRef.current;
  }, []);

  const enqueue = useCallback(
    (text: string, turnId: string) => {
      const generation = generationRef.current;
      const signal = abortRef.current.signal;
      const audio = api.tts(optionsRef.current.scenarioId, text, signal).catch((error: unknown) => {
        if (!signal.aborted) console.warn('[tts] synthesis failed', error);
        return null;
      });

      chainRef.current = chainRef.current.then(async () => {
        const pcm = await audio;
        if (!pcm || generation !== generationRef.current) return;
        if (!firstAudioSentRef.current.has(turnId)) {
          firstAudioSentRef.current.add(turnId);
          optionsRef.current.onFirstAudio?.(turnId);
        }
        if (!optionsRef.current.speakViaAvatar(pcm)) player().play(pcm);
      });
    },
    [player],
  );

  const stop = useCallback(() => {
    generationRef.current += 1;
    abortRef.current.abort();
    abortRef.current = new AbortController();
    chainRef.current = Promise.resolve();
    optionsRef.current.interruptAvatar();
    playerRef.current?.stop();
  }, []);

  const unlock = useCallback(() => player().unlock(), [player]);
  const getAudioLevel = useCallback(() => playerRef.current?.getLevel() ?? 0, []);

  useEffect(() => () => playerRef.current?.dispose(), []);

  return { enqueue, stop, unlock, localPlaying, getAudioLevel };
}
