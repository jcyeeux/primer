import { useState } from 'react';
import { sendCode, signOut, syncNow, useSync, verifyCode } from '../core/sync';

const STATUS: Record<string, string> = {
  syncing: 'Syncing…',
  synced: 'Synced',
  offline: 'Offline. Syncs when you reconnect.',
  error: "Couldn't sync",
};

export function Account() {
  const sync = useSync();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (sync.status === 'off') return null;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sync.email) {
    return (
      <section className="card">
        <h2 className="card-title">Account</h2>
        <p className="small">{sync.email}</p>
        <p className="muted small" data-status={sync.status}>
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

  return (
    <section className="card">
      <h2 className="card-title">Account</h2>
      <p className="muted small">Sign in to keep your progress on every device.</p>
      {step === 'email' ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await sendCode(email.trim());
              setStep('code');
            });
          }}
        >
          <input className="text-input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required aria-label="Email" />
          <button className="btn primary small pressable" disabled={busy || !email.includes('@')}>{busy ? <span className="spinner" aria-label="Sending" /> : 'Email me a code'}</button>
        </form>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => verifyCode(email.trim(), code.trim()));
          }}
        >
          <p className="small">Enter the code sent to {email}.</p>
          <input className="text-input code-input" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))} aria-label="Code" />
          <div className="row gap-s">
            <button type="button" className="btn ghost small pressable" onClick={() => { setStep('email'); setCode(''); }}>Back</button>
            <button className="btn primary small grow pressable" disabled={busy || code.length < 6}>{busy ? <span className="spinner" aria-label="Signing in" /> : 'Sign in'}</button>
          </div>
        </form>
      )}
      {message && <p className="bad-text small">{message}</p>}
    </section>
  );
}
