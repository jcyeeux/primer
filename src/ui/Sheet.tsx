import { useEffect, useRef, type ReactNode } from 'react';
import { CloseIcon } from './Icons';

/**
 * Bottom sheet. Slides from the bottom on phones, scales gently in the middle on
 * wide screens. CSS transitions (not keyframes) so a quick open/close retargets smoothly.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);

  return (
    <div className="sheet-root" data-open={open} aria-hidden={!open} {...({ inert: open ? undefined : '' } as object)}>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={panel}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn subtle pressable" onClick={onClose} aria-label="Close">
            <CloseIcon width={18} height={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
