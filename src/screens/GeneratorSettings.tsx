import { useState } from 'react';
import { useStore } from '../core/store';
import { generator, GeneratorError } from '../core/generator';

export function GeneratorSettings() {
  const saved = useStore((s) => s.generator);
  const setGenerator = useStore((s) => s.setGenerator);
  const [url, setUrl] = useState(saved.url);
  const [token, setToken] = useState(saved.token);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  async function test() {
    const cfg = { url: url.trim(), token: token.trim() };
    setTesting(true);
    setStatus(null);
    try {
      const h = await generator.health(cfg);
      if (h.tokenRequired && !cfg.token) throw new GeneratorError('This generator needs an access token.');
      setGenerator(cfg);
      setStatus({ ok: true, text: 'Connected and saved.' });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof GeneratorError ? e.message : "Couldn't connect." });
    } finally {
      setTesting(false);
    }
  }

  return (
    <section className="card">
      <h2 className="card-title">Lesson generator</h2>
      <p className="muted small">The service that turns your materials into lessons. It holds the API key, so the key never touches this device. Studying works without it.</p>
      <label className="field">
        <span>Address</span>
        <input className="text-input" type="url" inputMode="url" placeholder="https://primer-generator.example.com" value={url} onChange={(e) => setUrl(e.target.value)} autoCapitalize="off" autoCorrect="off" spellCheck={false} />
      </label>
      <label className="field">
        <span>Access token</span>
        <input className="text-input" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
      </label>
      <div className="row gap-s">
        <button className="btn secondary small pressable" onClick={test} disabled={!url.trim() || testing}>
          {testing ? <span className="spinner" aria-label="Testing" /> : 'Test and save'}
        </button>
        {saved.url && (
          <button className="btn ghost small pressable" onClick={() => { setGenerator({ url: '', token: '' }); setUrl(''); setToken(''); setStatus(null); }}>
            Disconnect
          </button>
        )}
      </div>
      {status && <p className={status.ok ? 'ok-note' : 'bad-text small'}>{status.text}</p>}
    </section>
  );
}
