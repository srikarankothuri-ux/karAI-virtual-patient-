import { useCallback, useEffect, useState } from 'react';
import type { ScenarioSummary } from '../../shared/types';
import { useAvatarSession } from '../hooks/useAvatarSession';
import { useConsultation } from '../hooks/useConsultation';
import { useSpeechOutput } from '../hooks/useSpeechOutput';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { api } from '../lib/api';
import { AvatarStage } from './AvatarStage';
import { ChatTimeline } from './ChatTimeline';
import { Composer } from './Composer';
import { DebriefModal } from './DebriefModal';
import { Icon } from './Icon';
import { PhaseStepper } from './PhaseStepper';
import { TelemetryDrawer } from './TelemetryDrawer';

interface Props {
  scenario: ScenarioSummary;
  avatarAvailable: boolean;
  onExit: () => void;
  onAccessDenied: () => void;
}

export function ConsultationView({ scenario, avatarAvailable, onExit, onAccessDenied }: Props) {
  const avatar = useAvatarSession();
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const [debriefOpen, setDebriefOpen] = useState(false);

  // Wire the pieces: speech output needs the avatar; consultation needs speech; voice needs consultation.
  let markFirstAudio: (turnId: string) => void = () => undefined;
  const speech = useSpeechOutput({
    scenarioId: scenario.id,
    speakViaAvatar: (pcm) => (avatar.isReady() ? avatar.speakPcm(pcm) : false),
    interruptAvatar: avatar.interrupt,
    onFirstAudio: (turnId) => markFirstAudio(turnId),
  });

  const consultation = useConsultation({ scenario, speak: speech.enqueue, stopSpeaking: speech.stop, onAccessDenied });
  markFirstAudio = consultation.markFirstAudio;

  const voice = useVoiceInput({
    onTranscript: (text, meta) => void consultation.send(text, { sttMs: meta.sttMs }),
    onNotice: (message) => consultation.pushNotice(message, 'warn'),
    onSpeechStart: () => speech.stop(), // barge-in: doctor starts talking → patient stops
  });

  useEffect(() => {
    void consultation.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (avatar.error) consultation.pushNotice(avatar.error, 'warn');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatar.error]);

  const toggleAvatar = () => {
    speech.unlock();
    if (avatar.status === 'idle' || avatar.status === 'error') void avatar.connect(scenario.id);
    else avatar.disconnect();
  };

  const submitDebrief = useCallback(
    async (diagnosis: string, plan: string) => {
      const token = consultation.getSessionToken();
      if (!token) throw new Error('The consultation has not started yet.');
      consultation.cancel();
      return api.debrief({ scenarioId: scenario.id, sessionToken: token, messages: consultation.getHistory(), diagnosis, plan });
    },
    [consultation, scenario.id],
  );

  const exit = () => {
    consultation.cancel();
    avatar.disconnect();
    onExit();
  };

  const thinking = consultation.status === 'thinking';
  const speaking = avatar.speaking || speech.localPlaying;
  const disabled = consultation.status === 'starting' || consultation.status === 'error';
  const avatarBusy = avatar.status === 'connecting' || avatar.status === 'reconnecting';

  return (
    <div className={`consult ${telemetryOpen ? 'with-drawer' : ''}`} onPointerDown={speech.unlock}>
      <header className="topbar">
        <div className="brand">
          <button className="icon-btn" onClick={exit} title="Back to cases">
            <Icon name="arrow_back" />
          </button>
          <img src="/karai_logo.png" alt="" className="brand-logo" />
          <span className="brand-name">KarAI</span>
          <span className="sep">/</span>
          <span className="crumb">{scenario.title}</span>
        </div>

        {consultation.state && <PhaseStepper phase={consultation.state.phase} />}

        <div className="topbar-actions">
          {avatarAvailable && (
            <button className={`btn ${avatar.status === 'connected' ? 'btn-ghost' : 'btn-outline'}`} onClick={toggleAvatar} disabled={avatarBusy}>
              <Icon name={avatar.status === 'connected' ? 'videocam_off' : avatarBusy ? 'progress_activity' : 'videocam'} className={avatarBusy ? 'spin' : ''} />
              {avatar.status === 'connected' ? 'Stop video' : avatarBusy ? 'Connecting…' : 'Video avatar'}
            </button>
          )}
          <button className={`btn btn-ghost ${telemetryOpen ? 'active' : ''}`} onClick={() => setTelemetryOpen((o) => !o)}>
            <Icon name="query_stats" /> Telemetry
          </button>
          <button className="btn btn-primary" onClick={() => setDebriefOpen(true)} disabled={disabled}>
            <Icon name="assignment_turned_in" /> End &amp; debrief
          </button>
        </div>
      </header>

      <main className="consult-grid">
        <AvatarStage
          scenario={scenario}
          videoRef={avatar.videoRef}
          avatarStatus={avatar.status}
          speaking={speaking}
          thinking={thinking}
          painScore={consultation.state?.painScore}
          getAudioLevel={speech.getAudioLevel}
        />
        <section className="chat-column">
          <ChatTimeline items={consultation.timeline} thinking={thinking && !consultation.timeline.some((i) => i.kind === 'patient' && i.streaming)} patientName={scenario.patient.name} />
          <Composer
            disabled={disabled}
            voiceState={voice.state}
            voiceMode={voice.mode}
            onToggleMic={() => {
              speech.unlock();
              voice.toggle();
            }}
            onSend={(text) => void consultation.send(text)}
          />
        </section>
      </main>

      <TelemetryDrawer open={telemetryOpen} onClose={() => setTelemetryOpen(false)} turns={consultation.turns} state={consultation.state} />
      <DebriefModal scenario={scenario} open={debriefOpen} onClose={() => setDebriefOpen(false)} onSubmit={submitDebrief} onRestart={exit} />
    </div>
  );
}
