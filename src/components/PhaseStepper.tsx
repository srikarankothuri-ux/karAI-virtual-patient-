import { CONSULTATION_PHASES, PHASE_LABELS, type ConsultationPhase } from '../../shared/types';

export function PhaseStepper({ phase }: { phase: ConsultationPhase }) {
  const current = CONSULTATION_PHASES.indexOf(phase);
  return (
    <ol className="phase-stepper" aria-label="Consultation stage">
      {CONSULTATION_PHASES.map((p, index) => (
        <li key={p} className={index < current ? 'done' : index === current ? 'active' : ''} aria-current={index === current ? 'step' : undefined}>
          <span className="phase-dot" />
          <span className="phase-label">{PHASE_LABELS[p]}</span>
        </li>
      ))}
    </ol>
  );
}
