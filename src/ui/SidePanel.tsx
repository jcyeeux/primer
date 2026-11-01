import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from './Icons';

interface SideSlot {
  /** The drawer element to render into, on wide screens. */
  target: HTMLElement | null;
  wide: boolean;
  occupy: () => () => void;
}

export const SidePanelContext = createContext<SideSlot>({ target: null, wide: false, occupy: () => () => {} });

/**
 * Content that belongs beside the lesson: in the right-hand drawer on wide screens,
 * inline in the lesson flow on phones. The drawer opens while one of these is mounted.
 */
export function SidePanel({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  const { target, wide, occupy } = useContext(SidePanelContext);
  const docked = wide && !!target;
  useEffect(() => (docked ? occupy() : undefined), [docked, occupy]);

  if (!docked) return <>{children}</>;
  return createPortal(
    <>
      <div className="drawer-head">
        <h2>{title}</h2>
        {onClose && (
          <button className="icon-btn subtle pressable" onClick={onClose} aria-label={`Close ${title.toLowerCase()}`}>
            <CloseIcon width={18} height={18} />
          </button>
        )}
      </div>
      <div className="drawer-body">{children}</div>
    </>,
    target!,
  );
}

export const useSidePanel = () => useContext(SidePanelContext);
