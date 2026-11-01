import { useState } from 'react';
import { useStore, type Flag, type Ref } from '../core/store';
import { Sheet } from '../ui/Sheet';

const REASONS: { id: Flag['reason']; label: string }[] = [
  { id: 'wrong', label: 'Answer key is wrong' },
  { id: 'unclear', label: 'Unclear' },
  { id: 'too-hard', label: 'Uses something not taught yet' },
];

export function FlagSheet({ open, itemRef, onClose }: { open: boolean; itemRef: Ref; onClose: () => void }) {
  const flag = useStore((s) => s.flag);
  const [reason, setReason] = useState<Flag['reason'] | null>(null);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);

  function submit() {
    if (!reason) return;
    flag({ ref: itemRef, reason, note: note.trim() || undefined });
    setSent(true);
    setTimeout(() => {
      onClose();
      setSent(false);
      setReason(null);
      setNote('');
    }, 900);
  }

  return (
    <Sheet open={open} onClose={onClose} title="Flag this exercise">
      {sent ? (
        <p className="sheet-done">Flag saved.</p>
      ) : (
        <>
          <div className="options">
            {REASONS.map((r) => (
              <button key={r.id} type="button" className="option pressable" data-state={reason === r.id ? 'selected' : 'idle'} onClick={() => setReason(r.id)}>
                <span className="option-text">
                  <strong>{r.label}</strong>
                </span>
              </button>
            ))}
          </div>
          <label className="field">
            <span>Note (optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          </label>
          <button className="btn primary block pressable" disabled={!reason} onClick={submit}>Save flag</button>
        </>
      )}
    </Sheet>
  );
}
