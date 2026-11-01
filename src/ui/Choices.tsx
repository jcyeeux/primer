import { inline } from './Rich';

export type ChoiceState = 'idle' | 'selected' | 'correct' | 'wrong' | 'dim';

export function OptionList({
  options,
  states,
  onPick,
  disabled,
  mono,
}: {
  options: string[];
  states: ChoiceState[];
  onPick: (i: number) => void;
  disabled?: boolean;
  mono?: boolean;
}) {
  return (
    <div className="options" role="radiogroup">
      {options.map((text, i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={states[i] === 'selected' || states[i] === 'correct' || states[i] === 'wrong'}
          className="option pressable"
          data-state={states[i]}
          disabled={disabled}
          onClick={() => onPick(i)}
        >
          <span className="option-key" aria-hidden>
            {String.fromCharCode(65 + i)}
          </span>
          <span className={mono ? 'option-text mono' : 'option-text'}>{mono ? text : inline(text)}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Tap-to-build sequence: tap items in the bank to add them in order, tap a placed
 * item to send it back. Easier on a phone than drag and drop, and just as clear.
 */
export function SequenceBuilder({
  items,
  order,
  onChange,
  locked,
  mono,
  verdict,
}: {
  items: string[];
  order: number[];
  onChange: (order: number[]) => void;
  locked: boolean;
  mono?: boolean;
  verdict?: 'correct' | 'wrong';
}) {
  const remaining = items.map((_, i) => i).filter((i) => !order.includes(i));
  return (
    <div className="sequence">
      <ol className="sequence-slots" data-verdict={verdict} aria-label="Your order">
        {order.map((idx, pos) => (
          <li key={idx}>
            <button type="button" className={`seq-item pressable${mono ? ' mono' : ''}`} disabled={locked} onClick={() => onChange(order.filter((o) => o !== idx))} aria-label={`Remove: ${items[idx]}`}>
              <span className="seq-num">{pos + 1}</span>
              <span className="seq-text">{mono ? items[idx] : inline(items[idx])}</span>
            </button>
          </li>
        ))}
        {order.length === 0 && <li className="sequence-empty">Tap the items below in the right order</li>}
      </ol>
      <div className="sequence-bank" aria-label="Items to place">
        {remaining.map((idx) => (
          <button key={idx} type="button" className={`seq-item bank pressable${mono ? ' mono' : ''}`} disabled={locked} onClick={() => onChange([...order, idx])}>
            <span className="seq-text">{mono ? items[idx] : inline(items[idx])}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Deterministic shuffle so the same exercise always appears the same way (and never already solved). */
export function shuffledIndices(n: number, seed: string): number[] {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rand = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let attempt = 0; attempt < 5; attempt++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    if (n < 2 || idx.some((v, i) => v !== i)) break;
  }
  return idx;
}
