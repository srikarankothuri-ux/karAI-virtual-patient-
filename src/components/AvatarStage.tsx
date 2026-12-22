import type { RefObject } from 'react';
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

export function AvatarStage({ scenario, videoRef, avatarStatus, speaking, thinking, painScore }: Props) {
  const live = avatarStatus === 'connected';
  return (
    <section className={`avatar-stage ${speaking ? 'is-speaking' : ''}`} aria-label={`${scenario.patient.name} video`}>
      <video ref={videoRef} className={`avatar-video ${live ? 'visible' : ''}`} autoPlay playsInline />
      {!live && <img className="avatar-portrait" src={scenario.image} alt={`${scenario.patient.name}, simulated patient`} />}

      <div className="stage-overlay top">
        <span className={`live-pill ${live ? 'live' : ''}`}>
          <span className="pulse" /> {STATUS_COPY[avatarStatus]}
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
