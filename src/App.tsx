import { useCallback, useEffect, useState } from 'react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import type { HealthResponse, ScenarioSummary } from '../shared/types';
import { AccessGate } from './components/AccessGate';
import { ConsultationView } from './components/ConsultationView';
import { Icon } from './components/Icon';
import { ScenarioPicker } from './components/ScenarioPicker';
import { ApiError, api, getAccessCode, setAccessCode } from './lib/api';

type View = { kind: 'loading' } | { kind: 'gate'; error?: string } | { kind: 'error'; message: string } | { kind: 'picker' } | { kind: 'consult'; scenario: ScenarioSummary };

export function App() {
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);

  const load = useCallback(async () => {
    setView({ kind: 'loading' });
    try {
      const [h, list] = await Promise.all([api.health(), api.scenarios()]);
      setHealth(h);
      setScenarios(list);
      if (h.accessCodeRequired && !getAccessCode()) setView({ kind: 'gate' });
      else setView({ kind: 'picker' });
    } catch (error) {
      setView({ kind: 'error', message: error instanceof Error ? error.message : 'Could not reach the KarAI API.' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAccessDenied = useCallback(() => {
    setAccessCode('');
    setView({ kind: 'gate', error: 'That access code was not accepted.' });
  }, []);

  const handleCode = async (code: string) => {
    setAccessCode(code);
    try {
      // Validate the code against a protected endpoint before entering.
      await api.createSession(scenarios[0]?.id ?? 'acute-appendicitis');
      setView({ kind: 'picker' });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'access_code_required') handleAccessDenied();
      else setView({ kind: 'picker' });
    }
  };

  switch (view.kind) {
    case 'loading':
      return (
        <>
          <main className="gate">
            <Icon name="progress_activity" className="spin big" />
          </main>
          <SpeedInsights />
        </>
      );
    case 'error':
      return (
        <>
          <main className="gate">
            <div className="gate-card">
              <h1>Connection problem</h1>
              <p>{view.message}</p>
              <button className="btn btn-primary" onClick={() => void load()}>
                <Icon name="refresh" /> Retry
              </button>
            </div>
          </main>
          <SpeedInsights />
        </>
      );
    case 'gate':
      return (
        <>
          <AccessGate onSubmit={(code) => void handleCode(code)} error={view.error} />
          <SpeedInsights />
        </>
      );
    case 'picker':
      return (
        <>
          <ScenarioPicker scenarios={scenarios} onSelect={(scenario) => setView({ kind: 'consult', scenario })} />
          {health && !health.configured.openai && <div className="config-banner">Server is missing OPENAI_API_KEY. Add it in Vercel → Settings → Environment Variables and redeploy.</div>}
          <SpeedInsights />
        </>
      );
    case 'consult':
      return (
        <>
          <ConsultationView
            key={view.scenario.id}
            scenario={view.scenario}
            avatarAvailable={health?.configured.liveAvatar ?? false}
            onExit={() => setView({ kind: 'picker' })}
            onAccessDenied={handleAccessDenied}
          />
          <SpeedInsights />
        </>
      );
  }
}
