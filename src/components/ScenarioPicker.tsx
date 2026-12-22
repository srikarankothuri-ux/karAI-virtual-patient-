import type { ScenarioSummary } from '../../shared/types';
import { Icon } from './Icon';

const DIFFICULTY_LABEL = { foundation: 'Foundation', core: 'Core', advanced: 'Advanced' } as const;

interface Props {
  scenarios: ScenarioSummary[];
  onSelect: (scenario: ScenarioSummary) => void;
}

export function ScenarioPicker({ scenarios, onSelect }: Props) {
  return (
    <main className="picker">
      <header className="picker-hero">
        <span className="eyebrow">
          <Icon name="stethoscope" /> Clinical Agent Platform
        </span>
        <h1>
          Practise real consultations with <span className="gradient-text">voice AI patients</span>
        </h1>
        <p>
          Each patient is a tool-using AI agent grounded in a clinical case file. Take a history, examine, order tests, and get an
          OSCE-style debrief.
        </p>
      </header>

      <section className="picker-grid" aria-label="Clinical scenarios">
        {scenarios.map((s) => (
          <button key={s.id} className="case-card" onClick={() => onSelect(s)}>
            <div className="case-image" style={{ backgroundImage: `url(${s.image})` }}>
              <span className={`difficulty difficulty-${s.difficulty}`}>{DIFFICULTY_LABEL[s.difficulty]}</span>
            </div>
            <div className="case-body">
              <span className="case-specialty">{s.specialty}</span>
              <h2>{s.title}</h2>
              <p className="case-complaint">{s.presentingComplaint}</p>
              <ul className="case-objectives">
                {s.learningObjectives.slice(0, 3).map((o) => (
                  <li key={o}>
                    <Icon name="check_small" /> {o}
                  </li>
                ))}
              </ul>
              <div className="case-footer">
                <span>
                  <Icon name="person" /> {s.patient.name}, {s.patient.age}
                </span>
                <span>
                  <Icon name="schedule" /> ~{s.estimatedMinutes} min
                </span>
              </div>
            </div>
          </button>
        ))}
      </section>
    </main>
  );
}
