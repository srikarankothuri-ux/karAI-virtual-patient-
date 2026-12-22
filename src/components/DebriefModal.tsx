import { useState, type FormEvent } from 'react';
import type { DebriefReport, ScenarioSummary } from '../../shared/types';
import { Icon } from './Icon';

interface Props {
  scenario: ScenarioSummary;
  open: boolean;
  onClose: () => void;
  onSubmit: (diagnosis: string, plan: string) => Promise<DebriefReport>;
  onRestart: () => void;
}

function ScoreRing({ score }: { score: number }) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg className="score-ring" viewBox="0 0 120 120" role="img" aria-label={`Overall score ${score} out of 100`}>
      <circle cx="60" cy="60" r={radius} className="ring-track" />
      <circle cx="60" cy="60" r={radius} className="ring-value" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - score / 100)} />
      <text x="60" y="58" textAnchor="middle" className="ring-score">{score}</text>
      <text x="60" y="78" textAnchor="middle" className="ring-label">/ 100</text>
    </svg>
  );
}

export function DebriefModal({ scenario, open, onClose, onSubmit, onRestart }: Props) {
  const [diagnosis, setDiagnosis] = useState('');
  const [plan, setPlan] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<DebriefReport | null>(null);

  if (!open) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      setReport(await onSubmit(diagnosis, plan));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate the debrief.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="debrief-title">
      <div className="modal">
        <header className="modal-header">
          <h2 id="debrief-title">
            <Icon name="assignment" /> {report ? 'OSCE debrief' : 'End consultation'}
          </h2>
          <button className="icon-btn" onClick={onClose} title="Close">
            <Icon name="close" />
          </button>
        </header>

        {!report && (
          <form className="debrief-form" onSubmit={submit}>
            <p>Present your findings as you would to a senior. Your score combines rubric coverage, red flags, diagnostic accuracy and an AI examiner's review of the transcript.</p>
            <label>
              Working diagnosis
              <input value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} placeholder={`What is wrong with ${scenario.patient.name.split(' ')[0]}?`} maxLength={400} required autoFocus />
            </label>
            <label>
              Management plan <span className="optional">(optional)</span>
              <textarea value={plan} onChange={(e) => setPlan(e.target.value)} placeholder="Immediate management, investigations, referrals, safety-netting…" maxLength={1500} rows={4} />
            </label>
            {error && <p className="form-error">{error}</p>}
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>Keep consulting</button>
              <button type="submit" className="btn btn-primary" disabled={loading || !diagnosis.trim()}>
                {loading ? <><Icon name="progress_activity" className="spin" /> Examiner reviewing…</> : <><Icon name="grading" /> Get debrief</>}
              </button>
            </div>
          </form>
        )}

        {report && (
          <div className="report">
            <section className="report-hero">
              <ScoreRing score={report.overallScore} />
              <div>
                <span className={`grade grade-${report.grade.toLowerCase()}`}>{report.grade}</span>
                <p>{report.summary}</p>
                <p className={`dx ${report.diagnosis.correct ? 'ok' : 'bad'}`}>
                  <Icon name={report.diagnosis.correct ? 'check_circle' : 'cancel'} filled />
                  Your diagnosis: <strong>{report.diagnosis.submitted || '—'}</strong>
                  {!report.diagnosis.correct && <> · Expected: <strong>{report.diagnosis.expected}</strong></>}
                </p>
              </div>
            </section>

            <section className="domain-grid">
              {report.domains.map((d) => (
                <div key={d.id} className="domain">
                  <div className="domain-head">
                    <span>{d.label}</span>
                    <span className="domain-score">{d.score}/5</span>
                  </div>
                  <div className="progress"><span style={{ width: `${(d.score / 5) * 100}%` }} /></div>
                  <p>{d.evidence}</p>
                </div>
              ))}
            </section>

            <div className="report-columns">
              <section>
                <h3><Icon name="thumb_up" /> Strengths</h3>
                <ul>{(report.strengths.length ? report.strengths : ['Completed the consultation.']).map((s) => <li key={s}>{s}</li>)}</ul>
              </section>
              <section>
                <h3><Icon name="trending_up" /> To improve</h3>
                <ul>{report.improvements.map((s) => <li key={s}>{s}</li>)}</ul>
              </section>
            </div>

            <div className="report-columns">
              <section>
                <h3><Icon name="flag" /> Red flags ({report.redFlags.covered}/{report.redFlags.total})</h3>
                <ul className="checklist">
                  {report.redFlags.items.map((i) => (
                    <li key={i.id} className={i.covered ? 'covered' : ''}><Icon name={i.covered ? 'check_circle' : 'cancel'} filled /> {i.label}</li>
                  ))}
                </ul>
              </section>
              <section>
                <h3><Icon name="key" /> Key findings</h3>
                <ul>{report.keyFindings.map((f) => <li key={f}>{f}</li>)}</ul>
                <p className="differentials"><strong>Differentials:</strong> {report.diagnosis.differentials.join(', ')}</p>
              </section>
            </div>

            <section className="model-answer">
              <h3><Icon name="school" /> Model management</h3>
              <p>{report.modelAnswer}</p>
            </section>

            <footer className="modal-actions">
              <span className="generated-by">{report.generatedBy === 'llm' ? 'Scored by rubric + AI examiner' : 'Scored by deterministic rubric'} · {report.turns} turns</span>
              <button className="btn btn-primary" onClick={onRestart}><Icon name="replay" /> Try another case</button>
            </footer>
          </div>
        )}
      </div>
    </div>
  );
}
