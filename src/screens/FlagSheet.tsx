import { useState } from 'react';
import { useStore, type Flag, type Ref } from '../core/store';
import { Sheet } from '../ui/Sheet';

const REASONS: { id: Flag['reason']; label: string; detail: string }[] = [
  { id: 'wrong', label: 'The answer key is wrong', detail: 'My answer should have counted, or the marked answer is incorrect.' },
  { id: 'unclear', label: "It's unclear", detail: "I couldn't tell what it was asking." },
  { id: 'too-hard', label: "It's too hard for now", detail: "It uses something the lesson hasn't taught yet." },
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
        <p className="sheet-done">Thanks. It's saved in Settings, so it can be fixed or regenerated.</p>
      ) : (
        <>
          <div className="options">
            {REASONS.map((r) => (
              <button key={r.id} type="button" className="option pressable" data-state={reason === r.id ? 'selected' : 'idle'} onClick={() => setReason(r.id)}>
                <span className="option-text">
                  <strong>{r.label}</strong>
                  <small>{r.detail}</small>
                </span>
              </button>
            ))}
          </div>
          <label className="field">
            <span>Anything else? (optional)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} />
          </label>
          <button className="btn primary block pressable" disabled={!reason} onClick={submit}>Save flag</button>
        </>
      )}
    </Sheet>
  );
}
