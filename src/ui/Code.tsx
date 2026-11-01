import { useRef, useState, type KeyboardEvent } from 'react';
import { highlight } from './highlight';
import { inline } from './Rich';

export function CodeBlock({ code, lineNumbers = true }: { code: string; lineNumbers?: boolean }) {
  const lines = code.split('\n');
  return (
    <pre className="code-block" aria-label="Code">
      {lineNumbers && (
        <span className="gutter" aria-hidden>
          {lines.map((_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </span>
      )}
      <code>{highlight(code)}</code>
    </pre>
  );
}

const SYMBOLS = ['(', ')', '"', ':', '=', '[', ']', '{', '}', ',', '.', '+', '_', '#', '⇥'];

/**
 * A plain textarea over a highlighted layer. Light, works with phone keyboards,
 * and handles the two things beginners trip on: tabs and indentation after a colon.
 */
export function CodeEditor({
  value,
  onChange,
  readOnly,
  label = 'Code editor',
  minLines = 4,
}: {
  value: string;
  onChange: (v: string) => void;
  readOnly?: boolean;
  label?: string;
  minLines?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const layer = useRef<HTMLPreElement>(null);
  const lines = Math.max(value.split('\n').length, minLines);

  function insert(text: string) {
    const el = ref.current;
    if (!el || readOnly) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const next = value.slice(0, s) + text + value.slice(e);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.selectionStart = el.selectionEnd = s + text.length;
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      insert('    ');
    } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
      const el = e.currentTarget;
      const before = value.slice(0, el.selectionStart);
      const current = before.slice(before.lastIndexOf('\n') + 1);
      let indent = /^\s*/.exec(current)?.[0] ?? '';
      if (current.trimEnd().endsWith(':')) indent += '    ';
      e.preventDefault();
      insert('\n' + indent);
    }
  }

  return (
    <div className="editor">
      <div className="editor-surface">
        <span className="gutter" aria-hidden>
          {Array.from({ length: lines }, (_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </span>
        <div className="editor-stack">
          <pre ref={layer} className="editor-layer" aria-hidden>
            <code>{highlight(value)}{'\n'}</code>
          </pre>
          <textarea
            ref={ref}
            aria-label={label}
            value={value}
            readOnly={readOnly}
            rows={lines}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            onKeyDown={onKeyDown}
            onChange={(e) => onChange(e.target.value)}
            onScroll={(e) => {
              if (layer.current) layer.current.scrollLeft = e.currentTarget.scrollLeft;
            }}
          />
        </div>
      </div>
      {!readOnly && (
        <div className="symbol-bar" role="toolbar" aria-label="Insert symbol">
          {SYMBOLS.map((s) => (
            <button
              key={s}
              type="button"
              className="symbol"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => insert(s === '⇥' ? '    ' : s === '"' ? '""' : s)}
              aria-label={s === '⇥' ? 'Indent' : `Insert ${s}`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function OutputPanel({ output, error, truncated, running }: { output?: string; error?: { plain: string; raw: string }; truncated?: boolean; running?: boolean }) {
  if (!running && output === undefined && !error) return null;
  return (
    <div className="output" role="status" aria-live="polite">
      <div className="output-label">{running ? 'Running…' : 'Output'}</div>
      {error && (
        <div className="output-error">
          <p>{inline(error.plain)}</p>
          <code>{error.raw}</code>
        </div>
      )}
      {output !== undefined && output !== '' && <pre className="output-text">{output}</pre>}
      {!running && !error && output === '' && <p className="output-empty">Nothing was printed.</p>}
      {truncated && <p className="output-empty">Output cut off after 400 lines.</p>}
    </div>
  );
}

/** Hook used by any screen that runs code: handles the run/stop cycle. */
export function useRunState() {
  const [state, setState] = useState<{ running: boolean; output?: string; error?: { plain: string; raw: string }; truncated?: boolean }>({ running: false });
  return [state, setState] as const;
}
