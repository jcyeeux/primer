import { useEffect, useState } from 'react';
import { CodeEditor, OutputPanel, useRunState } from '../ui/Code';
import { python } from '../runner/python';
import { explainError } from '../runner/explain';
import { PlayIcon, RunnerBadge, useRunnerStatus } from '../modules/python';
import { go } from '../ui/router';

const KEY = 'primer-playground';
const DEFAULT = '# Try anything here. Nothing you do can break the lesson.\nname = "JC"\nfor i in range(3):\n    print(f"Hello {name}, round {i + 1}")\n';

const readSaved = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

export function openInPlayground(code: string) {
  try {
    localStorage.setItem(KEY, code);
  } catch {
    /* storage can be unavailable in private mode */
  }
  go('playground');
}

export function Playground() {
  const [code, setCode] = useState(() => readSaved() ?? DEFAULT);
  const [run, setRun] = useRunState();
  const status = useRunnerStatus();

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(KEY, code);
      } catch {
        /* ignore */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [code]);

  async function onRun() {
    setRun({ running: true });
    const r = await python.run(code);
    if (!r) return setRun({ running: false, error: { plain: "Python couldn't load on this device. Check your connection and reload once; after that it works offline.", raw: 'Runner unavailable' } });
    setRun({ running: false, output: r.stdout, truncated: r.truncated, error: r.error ? { plain: explainError(r.error), raw: `${r.error.type}: ${r.error.message}` } : undefined });
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Playground</h1>
        <p className="muted">Write and run any Python. Runs on your device, stops after 5 seconds.</p>
      </header>
      <CodeEditor value={code} onChange={setCode} minLines={8} label="Playground code" />
      <div className="run-row">
        <RunnerBadge status={status} />
        <div className="row gap-s">
          <button className="btn ghost small pressable" onClick={() => setCode('')}>Clear</button>
          {run.running ? (
            <button className="btn secondary small pressable" onClick={() => python.stop()}>Stop</button>
          ) : (
            <button className="btn primary small pressable" onClick={onRun} disabled={status === 'unavailable'}>
              <PlayIcon /> Run
            </button>
          )}
        </div>
      </div>
      <OutputPanel {...run} />
      <button className="btn ghost small pressable back-link" onClick={() => history.back()}>Back</button>
    </div>
  );
}
