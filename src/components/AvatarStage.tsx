import { useEffect, useRef, useState, type RefObject } from 'react';
import type { ScenarioSummary } from '../../shared/types';
import type { AvatarStatus } from '../hooks/useAvatarSession';
import { loadVideoSpeechMap, type ClipSpeechMap } from '../lib/pcm';
import { Icon } from './Icon';

interface Props {
  scenario: ScenarioSummary;
  videoRef: RefObject<HTMLVideoElement>;
  avatarStatus: AvatarStatus;
  speaking: boolean;
  thinking: boolean;
  painScore?: number;
  /** Real-time speaker RMS amplitude (0..1) from Web Audio AnalyserNode. */
  getAudioLevel?: () => number;
}

const STATUS_COPY: Record<AvatarStatus, string> = {
  idle: 'Audio-only mode',
  connecting: 'Connecting video avatar…',
  connected: 'Live video',
  reconnecting: 'Reconnecting avatar…',
  error: 'Audio-only mode (video unavailable)',
};

/** Speaker RMS threshold above which output counts as active phonation. */
const VOICE_ATTACK_THRESHOLD = 0.028;
/** Hold across 30–70 ms stop-consonants (p/t/k) so lips stay smooth mid-word, while closing on commas & sentence gaps. */
const VOICE_RELEASE_HOLD_MS = 90;
const FALLBACK_START_PAD_S = 0.65;
const FALLBACK_END_PAD_S = 0.75;

/**
 * Audio-envelope-driven HeyGen video avatar:
 * 1. Decodes `talking.mp4`'s embedded audio track once (`ClipSpeechMap`) so any
 *    internal comma/period pauses inside `talking.mp4` are skipped automatically.
 * 2. Samples live Web Audio `AnalyserNode` output at 60 fps so the talking video
 *    is visible ONLY while actual voice sound is leaving the speakers, snapping
 *    back to the closed-mouth `idle.mp4` during pauses and between sentences.
 * 3. Modulates `playbackRate` with syllable energy so mouth cadence follows speech.
 */
function useLoopVideo(scenario: ScenarioSummary, speaking: boolean, enabled: boolean, getAudioLevel?: () => number) {
  const stageRef = useRef<HTMLElement | null>(null);
  const idleRef = useRef<HTMLVideoElement | null>(null);
  const talkingRef = useRef<HTMLVideoElement | null>(null);
  const barsRef = useRef<HTMLDivElement | null>(null);
  const speechMapRef = useRef<ClipSpeechMap | null>(null);
  const [ready, setReady] = useState({ idle: false, talking: false });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setReady({ idle: false, talking: false });
    setFailed(false);
    speechMapRef.current = null;
    const talkingUrl = scenario.loopVideo?.talking;
    if (!talkingUrl) return;
    let cancelled = false;
    void loadVideoSpeechMap(talkingUrl).then((map) => {
      if (!cancelled) speechMapRef.current = map;
    });
    return () => {
      cancelled = true;
    };
  }, [scenario.loopVideo?.idle, scenario.loopVideo?.talking]);

  const available = enabled && Boolean(scenario.loopVideo) && !failed && ready.idle && ready.talking;

  useEffect(() => {
    const talking = talkingRef.current;
    if (!available || !talking) return;

    if (!speaking) {
      talking.classList.remove('visible');
      stageRef.current?.classList.remove('is-speaking');
      talking.pause();
      return;
    }

    let rafId = 0;
    let mouthOpen = false;
    let lastVoicedAt = -Infinity;

    const ensureActiveFrame = (randomize = false) => {
      const map = speechMapRef.current;
      if (map) {
        const nextT = map.ensureVoicedTime(talking.currentTime, randomize);
        if (Math.abs(nextT - talking.currentTime) > 0.03) {
          talking.currentTime = nextT;
        }
        return;
      }
      const dur = talking.duration;
      if (!Number.isFinite(dur) || dur <= FALLBACK_START_PAD_S + FALLBACK_END_PAD_S + 0.5) return;
      const minT = FALLBACK_START_PAD_S;
      const maxT = dur - FALLBACK_END_PAD_S;
      if (randomize) {
        talking.currentTime = minT + Math.random() * (maxT - minT - 0.4);
      } else if (talking.currentTime < minT || talking.currentTime >= maxT) {
        talking.currentTime = minT;
      }
    };

    ensureActiveFrame(true);

    const tick = (now: number) => {
      const level = getAudioLevel ? getAudioLevel() : 0.45;
      if (level >= VOICE_ATTACK_THRESHOLD) {
        lastVoicedAt = now;
      }
      const shouldOpen = level >= VOICE_ATTACK_THRESHOLD || now - lastVoicedAt <= VOICE_RELEASE_HOLD_MS;

      if (shouldOpen) {
        ensureActiveFrame(false);
        const targetRate = 0.88 + Math.min(0.32, level * 0.42);
        if (Math.abs(talking.playbackRate - targetRate) > 0.03) {
          talking.playbackRate = targetRate;
        }
        if (!mouthOpen) {
          mouthOpen = true;
          talking.classList.add('visible');
          stageRef.current?.classList.add('is-speaking');
          if (talking.paused) void talking.play().catch(() => undefined);
        }
      } else if (mouthOpen) {
        mouthOpen = false;
        talking.classList.remove('visible');
        stageRef.current?.classList.remove('is-speaking');
        talking.pause();
      }

      if (barsRef.current) {
        const spans = barsRef.current.children;
        const weights = [0.55, 0.9, 1.0, 0.8, 0.5];
        for (let i = 0; i < spans.length; i++) {
          const el = spans[i] as HTMLElement | undefined;
          if (!el) continue;
          const h = shouldOpen ? Math.round(6 + Math.min(20, level * 26 * (weights[i] ?? 0.7))) : 6;
          el.style.height = `${h}px`;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      talking.classList.remove('visible');
      stageRef.current?.classList.remove('is-speaking');
      talking.pause();
      if (barsRef.current) {
        for (const child of Array.from(barsRef.current.children)) {
          (child as HTMLElement).style.height = '';
        }
      }
    };
  }, [available, getAudioLevel, speaking]);

  return { stageRef, idleRef, talkingRef, barsRef, available, setReady, setFailed };
}

export function AvatarStage({ scenario, videoRef, avatarStatus, speaking, thinking, painScore, getAudioLevel }: Props) {
  const live = avatarStatus === 'connected';
  const loop = useLoopVideo(scenario, speaking, !live, getAudioLevel);
  const showLoop = !live && loop.available;

  const statusText = live ? STATUS_COPY.connected : showLoop ? 'HeyGen video avatar' : STATUS_COPY[avatarStatus];

  return (
    <section ref={loop.stageRef} className={`avatar-stage ${live && speaking ? 'is-speaking' : ''}`} aria-label={`${scenario.patient.name} video`}>
      <video ref={videoRef} className={`avatar-video ${live ? 'visible' : ''}`} autoPlay playsInline />

      {scenario.loopVideo && !live && (
        <>
          <video
            ref={loop.idleRef}
            className={`loop-video ${showLoop ? 'visible' : ''}`}
            src={scenario.loopVideo.idle}
            muted
            loop
            autoPlay
            playsInline
            preload="auto"
            onLoadedData={() => loop.setReady((r) => ({ ...r, idle: true }))}
            onError={() => loop.setFailed(true)}
          />
          <video
            ref={loop.talkingRef}
            className="loop-video talking"
            src={scenario.loopVideo.talking}
            muted
            loop
            playsInline
            preload="auto"
            onLoadedData={() => loop.setReady((r) => ({ ...r, talking: true }))}
            onError={() => loop.setFailed(true)}
          />
        </>
      )}

      {!live && !showLoop && <img className="avatar-portrait" src={scenario.image} alt={`${scenario.patient.name}, simulated patient`} />}

      <div className="stage-overlay top">
        <span className={`live-pill ${live || showLoop ? 'live' : ''}`}>
          <span className="pulse" /> {statusText}
        </span>
        {painScore !== undefined && (
          <span className="pain-pill" title="Patient-reported pain">
            <Icon name="bolt" /> Pain {painScore}/10
          </span>
        )}
      </div>

      <div className="stage-overlay bottom">
        <div>
          <strong>{scenario.patient.name}</strong>
          <span>
            {scenario.patient.age} · {scenario.patient.occupation}
          </span>
        </div>
        <div ref={loop.barsRef} className={`voice-bars ${live && speaking ? 'active' : ''} ${thinking ? 'thinking' : ''}`} aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} style={{ animationDelay: `${i * 0.11}s` }} />
          ))}
        </div>
      </div>
    </section>
  );
}
