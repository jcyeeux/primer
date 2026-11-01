import { useRef, useState, type ReactNode } from 'react';

/**
 * Hold-to-confirm for destructive actions. The fill is slow and deliberate while
 * pressing (clip-path, 1.6s linear) and snaps back fast on release.
 */
export function HoldButton({ onConfirm, children }: { onConfirm: () => void; children: ReactNode }) {
  const timer = useRef<number>();
  const [done, setDone] = useState(false);
  const start = () => {
    timer.current = window.setTimeout(() => {
      onConfirm();
      setDone(true);
      setTimeout(() => setDone(false), 1800);
    }, 1600);
  };
  const cancel = () => clearTimeout(timer.current);
  return (
    <button
      type="button"
      className="hold pressable"
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && start()}
      onKeyUp={cancel}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="hold-label">{done ? 'Progress reset' : children}</span>
      <span className="hold-fill" aria-hidden>
        <span className="hold-label">{done ? 'Progress reset' : children}</span>
      </span>
    </button>
  );
}
