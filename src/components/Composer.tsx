import { useState, type FormEvent } from 'react';
import type { VoiceMode, VoiceState } from '../hooks/useVoiceInput';
import { Icon } from './Icon';

interface Props {
  disabled: boolean;
  voiceState: VoiceState;
  voiceMode: VoiceMode;
  onToggleMic: () => void;
  onSend: (text: string) => void;
}

const SUGGESTIONS = ["Hello, I'm Dr Patel. What's brought you in today?", "I'd like to examine you, is that okay?", "We'll take some blood tests and an ECG."];

export function Composer({ disabled, voiceState, voiceMode, onToggleMic, onSend }: Props) {
  const [text, setText] = useState('');
  const listening = voiceState === 'listening';

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const value = text.trim();
    if (!value || disabled) return;
    onSend(value);
    setText('');
  };

  return (
    <div className="composer">
      {!disabled && text.length === 0 && (
        <div className="suggestions" aria-label="Suggested phrases">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => onSend(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form className={`input-pill ${listening ? 'listening' : ''}`} onSubmit={submit}>
        <button
          type="button"
          className={`mic-btn ${listening ? 'recording' : ''}`}
          onClick={onToggleMic}
          disabled={disabled || voiceState === 'transcribing'}
          aria-pressed={listening}
          title={listening ? 'Stop listening' : `Speak (${voiceMode === 'browser' ? 'browser speech' : 'Whisper'})`}
        >
          <Icon name={voiceState === 'transcribing' ? 'graphic_eq' : listening ? 'stop' : 'mic'} />
        </button>
        <input
          value={listening ? '' : text}
          onChange={(e) => setText(e.target.value)}
          placeholder={listening ? 'Listening… speak to the patient' : voiceState === 'transcribing' ? 'Transcribing…' : 'Ask a clinical question…'}
          disabled={disabled || listening}
          aria-label="Message to patient"
          autoComplete="off"
          maxLength={1500}
        />
        <button type="submit" className={`send-btn ${text.trim() ? 'active' : ''}`} disabled={disabled || !text.trim()} title="Send">
          <Icon name="arrow_upward" />
        </button>
      </form>
      <p className="composer-hint">
        Speaking interrupts the patient instantly · STT: {voiceMode === 'browser' ? 'Web Speech API' : 'OpenAI Whisper'} · KarAI is a training tool, not
        medical advice.
      </p>
    </div>
  );
}
