import { useState } from 'react';
import { CodeEditor, OutputPanel, useRunState } from '../../ui/Code';
import { python } from '../../runner/python';
import { explainError } from '../../runner/explain';
import { PlayIcon, RunnerBadge, useRunnerStatus } from './index';

/** Editor, Run/Stop and output. Used by the Code tab, the lesson drawer and the phone accordion. */
export function PythonPlayground({ initialCode, minLines = 6, onChange }: { initialCode: string; minLines?: number; onChange?: (code: string) => void }) {
  const [code, setCode] = useState(initialCode);
  const [run, setRun] = useRunState();
  const status = useRunnerStatus();

  async function onRun() {
    setRun({ running: true });
    const r = await python.run(code);
    if (!r) return setRun({ running: false, error: { plain: "Python didn't load. Reconnect and reload once; then it works offline.", raw: 'Runner unavailable' } });
    setRun({ running: false, output: r.stdout, truncated: r.truncated, error: r.error ? { plain: explainError(r.error), raw: `${r.error.type}: ${r.error.message}` } : undefined });
  }

  return (
    <div className="code-exercise">
      <CodeEditor
        value={code}
        onChange={(c) => {
          setCode(c);
          onChange?.(c);
        }}
        minLines={minLines}
        label="Playground code"
      />
      <div className="run-row">
        <RunnerBadge status={status} />
        {run.running ? (
          <button className="btn secondary small pressable" onClick={() => python.stop()}>Stop</button>
        ) : (
          <button className="btn primary small pressable" onClick={onRun} disabled={status === 'unavailable'}>
            <PlayIcon /> Run
          </button>
        )}
      </div>
      <OutputPanel {...run} />
    </div>
  );
}
