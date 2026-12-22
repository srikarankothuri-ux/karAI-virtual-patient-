import { useEffect, useRef } from 'react';
import type { TimelineItem } from '../hooks/useConsultation';
import { ClinicalCardView } from './ClinicalCard';
import { Icon } from './Icon';

interface Props {
  items: TimelineItem[];
  thinking: boolean;
  patientName: string;
}

export function ChatTimeline({ items, thinking, patientName }: Props) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [items, thinking]);

  return (
    <div className="timeline" role="log" aria-live="polite" aria-label="Consultation transcript">
      {items.map((item) => {
        switch (item.kind) {
          case 'doctor':
            return (
              <div key={item.id} className="msg msg-doctor">
                <span className="msg-author">You</span>
                <p>{item.text}</p>
              </div>
            );
          case 'patient':
            return (
              <div key={item.id} className={`msg msg-patient ${item.streaming ? 'streaming' : ''}`}>
                <span className="msg-author">{patientName}</span>
                <p>{item.text}</p>
              </div>
            );
          case 'card':
            return <ClinicalCardView key={item.id} card={item.card} />;
          case 'notice':
            return (
              <div key={item.id} className={`notice notice-${item.tone}`}>
                <Icon name={item.tone === 'error' ? 'error' : item.tone === 'warn' ? 'warning' : 'info'} />
                <span>{item.text}</span>
              </div>
            );
          default:
            return null;
        }
      })}
      {thinking && (
        <div className="msg msg-patient typing" aria-label="Patient is responding">
          <span className="dot" />
          <span className="dot" />
          <span className="dot" />
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
