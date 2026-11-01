import { useMemo, useSyncExternalStore } from 'react';
import type { ExerciseModule, ExerciseType, GradeResult, RendererProps } from '../../core/module';
import { inline } from '../../ui/Rich';
import type { CodeTests, ExerciseScreen } from '../../core/types';
import { OrderRenderer, choiceStates, validateChoice, type ChoiceData } from '../core-pack';
import { CodeBlock, CodeEditor, OutputPanel, useRunState } from '../../ui/Code';
import { OptionList, shuffledIndices } from '../../ui/Choices';
import { python } from '../../runner/python';
import { explainError } from '../../runner/explain';
import { SidePanel } from '../../ui/SidePanel';
import { PythonPlayground } from './Playground';

export function useRunnerStatus() {
  return useSyncExternalStore(python.subscribe, python.getStatus);
}

/** Normalizes code for the offline fallback: ignores spacing and quote style. */
export function normalizeCode(code: string) {
  return code
    .replace(/#[^\n]*/g, '')
    .replace(/'/g, '"')
    .replace(/[ \t]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
    .replace(/ ?([()[\]{},:=+\-*/]) ?/g, '$1');
}

async function gradeCode(code: string, tests: CodeTests, solution: string): Promise<GradeResult> {
  const result = await python.run(code, tests);
  if (!result) {
    const correct = normalizeCode(code) === normalizeCode(solution);
    return {
      correct,
      fallback: true,
    };
  }
  if (result.error) {
    return {
      correct: false,
      output: result.stdout || undefined,
      error: { plain: explainError(result.error), raw: `${result.error.type}: ${result.error.message}` },
    };
  }
  const t = result.tests;
  const reqs = t?.requirements ?? [];
  const missed = reqs.filter((r) => !r.ok);
  const criteria = [
    ...(t?.expectedStdout != null ? [{ label: OUTPUT_CRITERION, ok: !!t.stdoutOk }] : []),
    ...reqs.map((r) => ({ label: r.message, ok: r.ok })),
  ];
  // The output is the source of truth, plus any requirement the exercise states up front.
  // Hidden asserts never fail a matching output.
  if (t?.expectedStdout != null) {
    if (t.stdoutOk && missed.length === 0) {
      const different = (t.assertFailures?.length ?? 0) > 0 || normalizeCode(code) !== normalizeCode(solution);
      return { correct: true, output: result.stdout, criteria, alternative: different ? solution : undefined };
    }
    if (!t.stdoutOk) return { correct: false, output: result.stdout, expected: t.expectedStdout, criteria, feedback: "The output doesn't match yet." };
    return { correct: false, criteria, feedback: 'Right output. Now meet the rest of the checklist.' };
  }
  const failures = t?.failures ?? [];
  return { correct: failures.length === 0, output: result.stdout, criteria: criteria.length ? criteria : undefined, feedback: failures[0] };
}

export const OUTPUT_CRITERION = '__output__';

/** The pass criteria, stated before the learner answers and ticked off after. */
export function Criteria({ tests, result }: { tests: CodeTests; result: GradeResult | null }) {
  const items = [
    ...(tests.stdout != null ? [{ label: OUTPUT_CRITERION }] : []),
    ...(tests.requirements ?? []).map((r) => ({ label: r.message })),
  ];
  if (!items.length) return null;
  const state = (label: string) => result?.criteria?.find((c) => c.label === label)?.ok;
  return (
    <div className="criteria">
      <span className="output-label">To pass</span>
      <ul>
        {items.map(({ label }) => {
          const ok = state(label);
          return (
            <li key={label} data-ok={ok === undefined ? undefined : String(ok)}>
              <span className="crit-mark" aria-label={ok === undefined ? undefined : ok ? 'Met' : 'Not met'}>{ok === undefined ? '' : ok ? '✓' : '✕'}</span>
              {label === OUTPUT_CRITERION ? (
                tests.stdout!.includes('\n') ? (
                  <span>Print exactly:<pre>{tests.stdout}</pre></span>
                ) : (
                  <span>Print <code className="inline-code">{tests.stdout}</code></span>
                )
              ) : (
                <span>{inline(label)}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------- Shared editor screen for fix-the-bug and type-it-yourself ---------- */

interface CodeData {
  starter?: string;
  solution: string;
  tests: CodeTests;
}

function CodeRenderer({ screen, response, onChange, locked, result }: RendererProps<CodeData, string>) {
  const [run, setRun] = useRunState();
  const status = useRunnerStatus();
  const code = response ?? screen.data.starter ?? '';

  async function onRun() {
    setRun({ running: true });
    const r = await python.run(code);
    if (!r) return setRun({ running: false, error: { plain: "Python didn't load.", raw: 'Python failed to load' } });
    setRun({
      running: false,
      output: r.stdout,
      truncated: r.truncated,
      error: r.error ? { plain: explainError(r.error), raw: `${r.error.type}: ${r.error.message}` } : undefined,
    });
  }

  return (
    <>
    <Criteria tests={screen.data.tests} result={result} />
    <SidePanel title="Your code">
    <div className="code-exercise">
      <CodeEditor value={code} onChange={onChange} readOnly={locked} minLines={8} />
      <div className="run-row">
        <RunnerBadge status={status} />
        {run.running ? (
          <button type="button" className="btn ghost small pressable" onClick={() => python.stop()}>Stop</button>
        ) : (
          <button type="button" className="btn secondary small pressable" onClick={onRun} disabled={status === 'unavailable'}>
            <PlayIcon /> Run
          </button>
        )}
      </div>
      <OutputPanel {...run} />
    </div>
    </SidePanel>
    </>
  );
}

export function RunnerBadge({ status }: { status: string }) {
  if (status === 'ready') return <span className="runner-badge" data-status="ready">Python ready</span>;
  if (status === 'unavailable') return <span className="runner-badge" data-status="off">Python unavailable</span>;
  return <span className="runner-badge" data-status="loading">Loading Python…</span>;
}

export function PlayIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d="M3 1.8v8.4a.6.6 0 0 0 .9.5l6.6-4.2a.6.6 0 0 0 0-1L3.9 1.3a.6.6 0 0 0-.9.5z" fill="currentColor" />
    </svg>
  );
}

function validateCode(d: any, needsStarter: boolean): string[] {
  const p: string[] = [];
  if (typeof d?.solution !== 'string') p.push('needs a solution.');
  if (needsStarter && typeof d?.starter !== 'string') p.push('needs starter code with the bug.');
  if (!d?.tests || (d.tests.stdout === undefined && !d.tests.asserts?.length && !d.tests.requirements?.length)) p.push('needs tests (an expected stdout).');
  if ((d?.tests?.requirements ?? []).some((r: any) => !r?.code || !r?.message)) p.push('every requirement needs code and a message.');
  return p;
}

const write: ExerciseType<CodeData, string> = {
  label: 'Type it yourself',
  kind: 'production',
  Renderer: CodeRenderer,
  isReady: (r, s) => (r ?? s.data.starter ?? '').trim() !== '' && (r ?? s.data.starter) !== s.data.starter,
  grade: (s, r) => gradeCode(r, s.data.tests, s.data.solution),
  answer: (s) => s.data.solution,
  validate: (d) => validateCode(d, false),
};

const fixBug: ExerciseType<CodeData, string> = {
  ...write,
  label: 'Fix the bug',
  validate: (d) => validateCode(d, true),
};

/* ---------- Tap to fill ---------- */

interface TapFillData {
  /** Code with ___ for each slot. */
  code: string;
  /** Tokens offered in the bank, including distractors. */
  tokens: string[];
  /** The correct token for each slot. */
  answer: string[];
}

function TapFillRenderer({ screen, response = [], onChange, locked, result }: RendererProps<TapFillData, (number | null)[]>) {
  const { code, tokens, answer } = screen.data;
  const display = useMemo(() => shuffledIndices(tokens.length, screen.id), [tokens.length, screen.id]);
  const segments = code.split('___');
  const used = new Set(response.filter((x): x is number => x !== null));

  function place(tokenIdx: number) {
    const next = [...response];
    const slot = Array.from({ length: answer.length }, (_, i) => i).find((i) => next[i] == null);
    if (slot === undefined) return;
    next[slot] = tokenIdx;
    onChange(next);
  }

  return (
    <div className="tapfill">
      <pre className="code-block tapfill-code">
        <code>
          {segments.map((seg, i) => (
            <span key={i}>
              {seg}
              {i < segments.length - 1 && (
                <button
                  type="button"
                  className="slot pressable"
                  disabled={locked || response[i] == null}
                  data-filled={response[i] != null}
                  data-verdict={result && response[i] != null ? (tokens[response[i]!] === answer[i] ? 'correct' : 'wrong') : undefined}
                  onClick={() => {
                    const next = [...response];
                    next[i] = null;
                    onChange(next);
                  }}
                  aria-label={response[i] != null ? `Slot ${i + 1}: ${tokens[response[i]!]}. Tap to clear.` : `Empty slot ${i + 1}`}
                >
                  {response[i] != null ? tokens[response[i]!] : ' '}
                </button>
              )}
            </span>
          ))}
        </code>
      </pre>
      <div className="token-bank">
        {display.map((t) => (
          <button key={t} type="button" className="token pressable" disabled={locked || used.has(t)} onClick={() => place(t)}>
            {tokens[t]}
          </button>
        ))}
      </div>
    </div>
  );
}

const tapFill: ExerciseType<TapFillData, (number | null)[]> = {
  label: 'Tap to fill',
  kind: 'recognition',
  Renderer: TapFillRenderer,
  isReady: (r, s) => !!r && s.data.answer.every((_, i) => r[i] != null),
  grade: (s, r) => {
    const wrong = s.data.answer.findIndex((a, i) => s.data.tokens[r[i]!] !== a);
    return { correct: wrong === -1, feedback: wrong === -1 ? undefined : `Slot ${wrong + 1} needs something else.` };
  },
  answer: (s) => {
    let i = 0;
    return s.data.code.replace(/___/g, () => s.data.answer[i++]);
  },
  validate: (d: any) => {
    const slots = (d?.code ?? '').split('___').length - 1;
    const p: string[] = [];
    if (!slots) p.push('code has no ___ slots.');
    if (!Array.isArray(d?.answer) || d.answer.length !== slots) p.push('needs one answer token per slot.');
    else if (!d.answer.every((a: string) => d.tokens?.includes(a))) p.push('every answer must appear in tokens.');
    if (new Set(d?.tokens ?? []).size !== (d?.tokens ?? []).length) p.push('tokens must be unique.');
    return p;
  },
};

/* ---------- Reorder lines ---------- */

interface ReorderData {
  lines: string[];
}

const reorder: ExerciseType<ReorderData, number[]> = {
  label: 'Reorder lines',
  kind: 'recognition',
  Renderer: (props) => <OrderRenderer {...(props as object as Parameters<typeof OrderRenderer>[0])} mono />,
  isReady: (r, s) => !!r && r.length === s.data.lines.length,
  grade: async (s, r) => {
    if (r.every((v, i) => v === i)) return { correct: true };
    // Any order that prints the same thing is also right.
    const [mine, key] = await Promise.all([python.run(r.map((i) => s.data.lines[i]).join('\n')), python.run(s.data.lines.join('\n'))]);
    if (mine && key && !mine.error && !key.error && mine.stdout === key.stdout) {
      return { correct: true, feedback: 'Different order from the original, but it does exactly the same thing.' };
    }
    const first = r.findIndex((v, i) => v !== i);
    return { correct: false, feedback: `Line ${first + 1} isn't in the right place yet.`, output: mine && !mine.error ? mine.stdout : undefined };
  },
  answer: (s) => s.data.lines.join('\n'),
  validate: (d: any) => (Array.isArray(d?.lines) && d.lines.length >= 2 ? [] : ['needs at least two lines.']),
};

/* ---------- Predict the output ---------- */

interface PredictData extends ChoiceData {
  code: string;
}

function PredictRenderer({ screen, response, onChange, locked, result }: RendererProps<PredictData, number>) {
  const { options, answer, code } = screen.data;
  return (
    <>
      <CodeBlock code={code} />
      <OptionList
        mono
        options={options.map((o) => o.text)}
        states={choiceStates(options.length, response, answer, !!result, !!result?.correct)}
        onPick={(i) => !locked && onChange(i)}
        disabled={locked}
      />
    </>
  );
}

const predict: ExerciseType<PredictData, number> = {
  label: 'Predict the output',
  kind: 'recognition',
  Renderer: PredictRenderer,
  isReady: (r) => r !== undefined,
  grade: (s, r) => ({ correct: r === s.data.answer, feedback: s.data.options[r]?.why }),
  answer: (s) => s.data.options[s.data.answer].text,
  validate: (d: any) => (typeof d?.code === 'string' ? validateChoice(d) : ['needs code.']),
};

export const pythonModule: ExerciseModule = {
  id: 'python',
  name: 'Python',
  version: 1,
  description: 'Runnable code exercises',
  types: { 'tap-fill': tapFill, reorder, predict, 'fix-bug': fixBug, write } as Record<string, ExerciseType>,
  Playground: PythonPlayground,
  guidance: `Order exercises from recognition to production within a lesson: tap-fill, reorder, predict, then fix-bug and write.
The printed output is the source of truth: every code exercise needs an expected stdout. If the lesson is about a specific method, state it as a requirement: it's shown as a pass criterion before the learner answers. Hidden asserts never fail a matching output.
Every predict answer key is produced by running the code. Fix-bug starter code must fail its tests; the solution must pass.
Only use the Python standard library. Never call input(), the network or an LLM API: use a recorded sample response, labelled as such.`,
};

export type { ExerciseScreen };
