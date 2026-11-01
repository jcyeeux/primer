import { useState } from 'react';
import { exportBackup, readBackup, restoreBackup, useStore, type BackupSummary } from '../core/store';
import { dayKey } from '../core/dates';

export function Backup() {
  const xp = useStore((s) => s.xp);
  const [pending, setPending] = useState<{ data: Record<string, unknown>; summary: BackupSummary } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function save() {
    const file = new File([exportBackup()], `primer-backup-${dayKey()}.json`, { type: 'application/json' });
    // On phones, the share sheet sends it to Files, AirDrop or another app.
    const coarse = window.matchMedia('(pointer: coarse)').matches;
    if (coarse && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Primer backup' });
        return setMessage({ ok: true, text: 'Backup saved.' });
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ ok: true, text: 'Backup downloaded.' });
  }

  async function pick(file: File) {
    setMessage(null);
    try {
      setPending(readBackup(await file.text()));
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    }
  }

  return (
    <section className="card">
      <h2 className="card-title">Backup</h2>
      <p className="muted small">This browser stores your progress. Save a backup to move it to another device or address.</p>
      {pending ? (
        <div className="restore">
          <p>
            Backup from {pending.summary.savedAt ? new Date(pending.summary.savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'an unknown date'}: {pending.summary.xp} XP, {pending.summary.lessons} lessons done
            {pending.summary.courses ? `, ${pending.summary.courses} added course${pending.summary.courses === 1 ? '' : 's'}` : ''}.
          </p>
          <p className="muted small">Restoring replaces your current progress ({xp} XP).</p>
          <div className="row gap-s">
            <button className="btn ghost small pressable" onClick={() => setPending(null)}>Cancel</button>
            <button
              className="btn primary small grow pressable"
              onClick={() => {
                restoreBackup(pending.data);
                setPending(null);
                setMessage({ ok: true, text: 'Progress restored.' });
              }}
            >
              Restore
            </button>
          </div>
        </div>
      ) : (
        <div className="row gap-s">
          <button className="btn secondary small pressable" onClick={save}>Save backup</button>
          <label className="btn ghost small pressable file-btn">
            Restore…
            <input
              type="file"
              accept=".json,application/json"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) pick(f);
              }}
            />
          </label>
        </div>
      )}
      {message && <p className={message.ok ? 'ok-note' : 'bad-text small'}>{message.text}</p>}
    </section>
  );
}
