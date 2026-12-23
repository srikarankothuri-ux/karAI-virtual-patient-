import { useEffect, useRef, useState, type RefObject } from 'react';
import type { ScenarioSummary } from '../../shared/types';
import type { AvatarStatus } from '../hooks/useAvatarSession';
import { Icon } from './Icon';

interface Props {
  scenario: ScenarioSummary;
  videoRef: RefObject<HTMLVideoElement>;
  avatarStatus: AvatarStatus;
  speaking: boolean;
  thinking: boolean;
  painScore?: number;
}

const STATUS_COPY: Record<AvatarStatus, string> = {
  idle: 'Audio-only mode',
  connecting: 'Connecting video avatar…',
  connected: 'Live video',
  reconnecting: 'Reconnecting avatar…',
  error: 'Audio-only mode (video unavailable)',
};

/**
 * Zero-cost video avatar: two pre-rendered HeyGen clips (idle + talking),
 * cross-faded on the patient's speaking state. Used whenever the live
 * LiveAvatar stream is not connected; falls back to the portrait if missing.
 */
function useLoopVideo(scenario: ScenarioSummary, speaking: boolean, enabled: boolean) {
  const idleRef = useRef<HTMLVideoElement | null>(null);
  const talkingRef = useRef<HTMLVideoElement | null>(null);
  const [ready, setReady] = useState({ idle: false, talking: false });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setReady({ idle: false, talking: false });
    setFailed(false);
  }, [scenario.loopVideo?.idle, scenario.loopVideo?.talking]);

  useEffect(() => {
    const talking = talkingRef.current;
    if (!enabled || !talking || !ready.talking) return;
    if (speaking) {
      // Start from a random point so repeated replies don't look identical.
      if (Number.isFinite(talking.duration) && talking.duration > 2) talking.currentTime = Math.random() * (talking.duration - 1.5);
      void talking.play().catch(() => undefined);
    } else {
      talking.pause();
    }
  }, [enabled, ready.talking, speaking]);

  const available = enabled && Boolean(scenario.loopVideo) && !failed && ready.idle && ready.talking;
  return { idleRef, talkingRef, available, setReady, setFailed };
}

export function AvatarStage({ scenario, videoRef, avatarStatus, speaking, thinking, painScore }: Props) {
  const live = avatarStatus === 'connected';
  const loop = useLoopVideo(scenario, speaking, !live);
  const showLoop = !live && loop.available;

  const statusText = live ? STATUS_COPY.connected : showLoop ? 'HeyGen video avatar' : STATUS_COPY[avatarStatus];

  return (
    <section className={`avatar-stage ${speaking ? 'is-speaking' : ''}`} aria-label={`${scenario.patient.name} video`}>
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
            className={`loop-video talking ${showLoop && speaking ? 'visible' : ''}`}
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
        <div className={`voice-bars ${speaking ? 'active' : ''} ${thinking ? 'thinking' : ''}`} aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} style={{ animationDelay: `${i * 0.11}s` }} />
          ))}
        </div>
      </div>
    </section>
  );
}
