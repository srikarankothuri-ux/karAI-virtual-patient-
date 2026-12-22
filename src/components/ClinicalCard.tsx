import type { ClinicalCard as Card, VitalSigns } from '../../shared/types';
import { Icon } from './Icon';

const VITAL_ROWS: Array<{ key: keyof VitalSigns; label: string; unit: string; abnormal: (v: number) => boolean }> = [
  { key: 'heartRate', label: 'HR', unit: 'bpm', abnormal: (v) => v > 100 || v < 50 },
  { key: 'systolic', label: 'BP', unit: 'mmHg', abnormal: (v) => v > 140 || v < 100 },
  { key: 'respiratoryRate', label: 'RR', unit: '/min', abnormal: (v) => v > 20 || v < 12 },
  { key: 'spo2', label: 'SpO₂', unit: '%', abnormal: (v) => v < 95 },
  { key: 'temperature', label: 'Temp', unit: '°C', abnormal: (v) => v >= 37.8 || v < 36 },
  { key: 'painScore', label: 'Pain', unit: '/10', abnormal: (v) => v >= 7 },
];

const ICONS: Record<Card['kind'], string> = { vitals: 'monitor_heart', examination: 'back_hand', investigation: 'labs' };

export function ClinicalCardView({ card }: { card: Card }) {
  return (
    <article className={`clinical-card kind-${card.kind}`}>
      <header>
        <Icon name={ICONS[card.kind]} />
        <span>{card.title}</span>
        <span className="card-tag">Doctor-only result</span>
      </header>

      {card.kind === 'vitals' && (
        <div className="vitals-grid">
          {VITAL_ROWS.map(({ key, label, unit, abnormal }) => {
            const value = card.vitals[key];
            const display = key === 'systolic' ? `${card.vitals.systolic}/${card.vitals.diastolic}` : value;
            return (
              <div key={key} className={`vital ${abnormal(value) ? 'abnormal' : ''}`}>
                <span className="vital-label">{label}</span>
                <span className="vital-value">{display}</span>
                <span className="vital-unit">{unit}</span>
              </div>
            );
          })}
        </div>
      )}

      {card.kind === 'examination' && (
        <ul className="finding-list">
          {card.findings.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}

      {card.kind === 'investigation' && (
        <>
          {card.results && (
            <table className="results-table">
              <tbody>
                {card.results.map((r) => (
                  <tr key={r.name} className={r.flag && r.flag !== 'N' ? 'flagged' : ''}>
                    <td>{r.name}</td>
                    <td className="mono">
                      {r.value} {r.unit}
                    </td>
                    <td className="ref">{r.reference}</td>
                    <td className="flag">{r.flag && r.flag !== 'N' ? r.flag : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {card.report && (
            <p className={`report ${card.available ? '' : 'muted'}`}>
              {card.report.split('\n').map((line) => (
                <span key={line}>{line}</span>
              ))}
            </p>
          )}
        </>
      )}
    </article>
  );
}
