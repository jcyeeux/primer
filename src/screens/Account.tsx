import { useState } from 'react';
import { createAccount, signIn, signOut, syncNow, useSync } from '../core/sync';

const STATUS: Record<string, string> = {
  syncing: 'Syncing…',
  synced: 'Synced',
  offline: 'Offline. Syncs when you reconnect.',
  error: "Couldn't sync",
};

export function Account() {
  const sync = useSync();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'in' | 'create' | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  if (sync.status === 'off') return null;

  if (sync.email) {
    return (
      <section className="card">
        <h2 className="card-title">Account</h2>
        <p className="small">{sync.email}</p>
        <p className="muted small">
          {STATUS[sync.status] ?? ''}
          {sync.status === 'synced' && sync.lastSynced ? ` · ${new Date(sync.lastSynced).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : ''}
          {sync.status === 'error' && sync.error ? `: ${sync.error}` : ''}
        </p>
        <div className="row gap-s">
          <button className="btn secondary small pressable" onClick={() => syncNow()} disabled={sync.status === 'syncing'}>Sync now</button>
          <button className="btn ghost small pressable" onClick={() => signOut()}>Sign out</button>
        </div>
      </section>
    );
  }

  async function run(kind: 'in' | 'create') {
    setBusy(kind);
    setMessage(null);
    try {
      if (kind === 'in') await signIn(email.trim(), password);
      else if (await createAccount(email.trim(), password)) setMessage({ ok: true, text: 'Account created. Open the confirmation link in your email, then sign in here.' });
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }

  const ready = email.includes('@') && password.length >= 8;
  return (
    <section className="card">
      <h2 className="card-title">Account</h2>
      <p className="muted small">Sign in to keep your progress on every device.</p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          run('in');
        }}
      >
        <input className="text-input" type="email" autoComplete="username" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
        <input className="text-input" type="password" autoComplete="current-password" placeholder="Password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} aria-label="Password" />
        <div className="row gap-s">
          <button type="button" className="btn ghost small pressable" disabled={!ready || !!busy} onClick={() => run('create')}>
            {busy === 'create' ? <span className="spinner" aria-label="Creating" /> : 'Create account'}
          </button>
          <button className="btn primary small grow pressable" disabled={!ready || !!busy}>
            {busy === 'in' ? <span className="spinner" aria-label="Signing in" /> : 'Sign in'}
          </button>
        </div>
      </form>
      {message && <p className={message.ok ? 'ok-note' : 'bad-text small'}>{message.text}</p>}
    </section>
  );
}
