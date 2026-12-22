import { useState } from 'react';
import type { PatientStateView } from '../../shared/types';
import type { TurnTelemetry } from '../hooks/useConsultation';
import { formatMs, formatUsd, percentile } from '../lib/format';
import { Icon } from './Icon';

interface Props {
  open: boolean;
  onClose: () => void;
  turns: TurnTelemetry[];
  state: PatientStateView | null;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="stat" title={hint}>
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

/** Instructor / engineer view: latency, cost, RAG, tools, guardrails and rubric coverage per turn. */
export function TelemetryDrawer({ open, onClose, turns, state }: Props) {
  const [tab, setTab] = useState<'turns' | 'coverage'>('turns');
  const [expanded, setExpanded] = useState<string | null>(null);

  const firstAudio = turns.map((t) => t.firstAudioMs).filter((v): v is number => v !== undefined);
  const ttft = turns.map((t) => t.ttftMs).filter((v): v is number => typeof v === 'number');
  const cost = turns.reduce((sum, t) => sum + (t.costUsd ?? 0), 0);
  const tokens = turns.reduce((sum, t) => sum + (t.promptTokens ?? 0) + (t.completionTokens ?? 0), 0);
  const guardrails = turns.reduce((sum, t) => sum + t.guardrails.length, 0);

  return (
    <aside className={`drawer ${open ? 'open' : ''}`} aria-hidden={!open} aria-label="Agent telemetry">
      <header className="drawer-header">
        <div>
          <h2>
            <Icon name="query_stats" /> Agent telemetry
          </h2>
          <p>Live trace of every agent turn</p>
        </div>
        <button className="icon-btn" onClick={onClose} title="Close telemetry">
          <Icon name="close" />
        </button>
      </header>

      <div className="stats-grid">
        <Stat label="p50 first audio" value={formatMs(percentile(firstAudio, 50))} hint="Doctor message sent → first patient audio" />
        <Stat label="p95 first audio" value={formatMs(percentile(firstAudio, 95))} />
        <Stat label="p50 TTFT" value={formatMs(percentile(ttft, 50))} hint="Server → first model token" />
        <Stat label="Session cost" value={formatUsd(cost)} hint={`${tokens.toLocaleString()} tokens (LLM only)`} />
        <Stat label="Turns" value={String(turns.length)} />
        <Stat label="Guardrail events" value={String(guardrails)} />
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'turns'} className={tab === 'turns' ? 'active' : ''} onClick={() => setTab('turns')}>
          Turn trace
        </button>
        <button role="tab" aria-selected={tab === 'coverage'} className={tab === 'coverage' ? 'active' : ''} onClick={() => setTab('coverage')}>
          Rubric coverage
        </button>
      </div>

      <div className="drawer-body">
        {tab === 'turns' && (
          <ol className="turn-list">
            {turns.length === 0 && <li className="empty">Send a message to see the agent trace.</li>}
            {[...turns].reverse().map((t, i) => {
              const isOpen = expanded === t.id;
              return (
                <li key={t.id} className={`turn ${t.error ? 'has-error' : ''}`}>
                  <button className="turn-summary" onClick={() => setExpanded(isOpen ? null : t.id)} aria-expanded={isOpen}>
                    <span className="turn-index">#{turns.length - i}</span>
                    <span className="turn-utterance">{t.utterance}</span>
                    <span className="turn-latency">{t.aborted ? 'interrupted' : formatMs(t.firstAudioMs)}</span>
                    <Icon name={isOpen ? 'expand_less' : 'expand_more'} />
                  </button>
                  {isOpen && (
                    <div className="turn-detail">
                      <dl className="kv">
                        {t.sttMs !== undefined && (<><dt>STT</dt><dd>{formatMs(t.sttMs)}</dd></>)}
                        <dt>Retrieval</dt><dd>{t.retrievalMs !== undefined ? `${t.retrievalMs} ms` : '–'}</dd>
                        <dt>TTFT</dt><dd>{formatMs(t.ttftMs)}</dd>
                        <dt>First sentence</dt><dd>{formatMs(t.firstSentenceMs)}</dd>
                        <dt>LLM total</dt><dd>{formatMs(t.llmTotalMs)}</dd>
                        <dt>First audio</dt><dd>{formatMs(t.firstAudioMs)}</dd>
                        <dt>Tokens</dt><dd>{t.promptTokens ?? 0} in / {t.completionTokens ?? 0} out</dd>
                        <dt>Cost</dt><dd>{formatUsd(t.costUsd)}</dd>
                        {t.phaseChange && (<><dt>Phase</dt><dd>{t.phaseChange.from} → {t.phaseChange.to}</dd></>)}
                      </dl>

                      {t.tools.length > 0 && (
                        <section>
                          <h4><Icon name="build" /> Tool calls</h4>
                          <ul className="trace-list">
                            {t.tools.map((tool) => (
                              <li key={tool.id} className={tool.ok ? '' : 'bad'}>
                                <code>{tool.name}</code>
                                <span>{tool.summary}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}

                      {t.retrieval.length > 0 && (
                        <section>
                          <h4><Icon name="travel_explore" /> Retrieved memories</h4>
                          <ul className="trace-list">
                            {t.retrieval.map((chunk) => (
                              <li key={chunk.id}>
                                <code>{chunk.score.toFixed(2)}</code>
                                <span>{chunk.text}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}

                      {t.guardrails.length > 0 && (
                        <section>
                          <h4><Icon name="shield" /> Guardrails</h4>
                          <ul className="trace-list">
                            {t.guardrails.map((g, idx) => (
                              <li key={`${g.rule}-${idx}`} className={`guard-${g.action}`}>
                                <code>{g.stage}:{g.rule}</code>
                                <span>{g.action}: {g.detail}</span>
                              </li>
                            ))}
                          </ul>
                        </section>
                      )}
                      {t.error && <p className="turn-error">{t.error}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        )}

        {tab === 'coverage' && state && (
          <div className="coverage">
            {[{ title: 'History taking', view: state.history }, { title: 'Red flags', view: state.redFlags }].map(({ title, view }) => (
              <section key={title}>
                <h4>
                  {title}
                  <span className="coverage-count">{view.covered}/{view.total}</span>
                </h4>
                <div className="progress"><span style={{ width: `${view.total ? (view.covered / view.total) * 100 : 0}%` }} /></div>
                <ul className="checklist">
                  {view.items.map((item) => (
                    <li key={item.id} className={item.covered ? 'covered' : ''}>
                      <Icon name={item.covered ? 'check_circle' : 'radio_button_unchecked'} filled={item.covered} /> {item.label}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <p className="coverage-note">Coverage is detected deterministically from your questions and feeds the OSCE debrief.</p>
          </div>
        )}
      </div>
    </aside>
  );
}
