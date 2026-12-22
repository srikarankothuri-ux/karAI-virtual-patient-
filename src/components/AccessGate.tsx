import { useState, type FormEvent } from 'react';
import { Icon } from './Icon';

export function AccessGate({ onSubmit, error }: { onSubmit: (code: string) => void; error?: string | null }) {
  const [code, setCode] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim()) onSubmit(code.trim());
  };
  return (
    <main className="gate">
      <form className="gate-card" onSubmit={submit}>
        <img src="/karai_logo.png" alt="" className="gate-logo" />
        <h1>KarAI access</h1>
        <p>This deployment is protected. Enter the access code you were given.</p>
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Access code" autoFocus aria-label="Access code" />
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary" type="submit" disabled={!code.trim()}>
          <Icon name="lock_open" /> Continue
        </button>
      </form>
    </main>
  );
}
