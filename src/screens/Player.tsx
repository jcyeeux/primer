import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useStore, type Ref } from '../core/store';
import { locate, locateLesson, useCourses } from '../core/content';
import { getExerciseType, getModule } from '../core/registry';
import type { GradeResult } from '../core/module';
import type { ConceptScreen, ExerciseScreen } from '../core/types';
import { Rich, inline } from '../ui/Rich';
import { CodeBlock } from '../ui/Code';
import { OutputPanel } from '../ui/Code';
import { BulbIcon, CloseIcon, FlagIcon, CheckIcon, CodeIcon } from '../ui/Icons';
import { SidePanel, SidePanelContext } from '../ui/SidePanel';
import { useMedia, WIDE } from '../ui/useMedia';
import { go } from '../ui/router';
import { FlagSheet } from './FlagSheet';
import { LessonDone } from './LessonDone';

export function Player({ runId }: { runId: string }) {
  const courses = useCourses();
  const run = useStore((s) => s.runs[runId]);
  const advance = useStore((s) => s.advance);
  const wide = useMedia(WIDE);
  const [drawer, setDrawer] = useState<HTMLElement | null>(null);
  const [occupants, setOccupants] = useState(0);
  const occupy = useCallback(() => {
    setOccupants((n) => n + 1);
    return () => setOccupants((n) => n - 1);
  }, []);
  const slot = useMemo(() => ({ target: drawer, wide, occupy }), [drawer, wide, occupy]);

  if (!run) {
    return (
      <div className="page center">
        <p>This lesson isn't open.</p>
        <button className="btn primary pressable" onClick={() => go('path')}>Back to path</button>
      </div>
    );
  }
  if (run.finishedAt) return <LessonDone run={run} />;

  const current = run.queue[run.index];
  const found = locate(courses, current);
  const title = run.kind === 'lesson' ? locateLesson(courses, run.id)?.lesson.title : run.kind === 'review' ? 'Review' : 'Warm-up';
  const exit = () => go(run.kind === 'lesson' ? 'path' : 'home');
  // A module that offers a sandbox powers "Try it" on concept examples.
  const playground = found?.course.modules.map((m) => getModule(m)?.Playground).find(Boolean);

  return (
    <SidePanelContext.Provider value={slot}>
    <div className="player-shell" data-drawer={wide && occupants > 0 ? 'open' : 'closed'}>
    <div className="player">
      <header className="player-bar">
        <button className="icon-btn pressable" onClick={exit} aria-label="Close and save progress">
          <CloseIcon />
        </button>
        <div className="progress" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={run.queue.length} aria-valuenow={run.index}>
          <div className="progress-fill" style={{ transform: `scaleX(${Math.max(0.02, run.index / run.queue.length)})` }} />
        </div>
        <span className="run-xp" aria-label={`${run.xp} XP this lesson`}>{run.xp} XP</span>
      </header>
      {found?.screen ? (
        found.screen.type === 'concept' ? (
          <ConceptView key={`${run.index}`} screen={found.screen} playground={playground} onNext={() => advance(run.id)} />
        ) : (
          <ExerciseView key={`${run.index}`} runId={run.id} itemRef={current} screen={found.screen} requeued={run.requeued.includes(current) && run.queue.indexOf(current) < run.index} />
        )
      ) : (
        <div className="page center">
          <p>This screen no longer exists.</p>
          <button className="btn primary pressable" onClick={() => advance(run.id)}>Skip it</button>
        </div>
      )}
    </div>
    <aside className="drawer" ref={setDrawer} aria-label="Code" />
    </div>
    </SidePanelContext.Provider>
  );
}

function useEnter(action: (() => void) | null) {
  const ref = useRef(action);
  ref.current = action;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || !ref.current) return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'TEXTAREA' && !(e.metaKey || e.ctrlKey)) return;
      if (t.tagName === 'BUTTON') return;
      e.preventDefault();
      ref.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function ConceptView({ screen, onNext, playground: Playground }: { screen: ConceptScreen; onNext: () => void; playground?: ComponentType<{ initialCode: string }> }) {
  useEnter(onNext);
  const [trying, setTrying] = useState(false);
  return (
    <>
      <main className="screen" aria-live="polite">
        <span className="eyebrow">New idea</span>
        {screen.title && <h1 className="screen-title">{screen.title}</h1>}
        <Rich text={screen.body} />
        {screen.code && (
          <div className="concept-code">
            <CodeBlock code={screen.code} />
            {Playground && (
              <button className="btn ghost small pressable try-toggle" aria-expanded={trying} onClick={() => setTrying((t) => !t)}>
                <CodeIcon width={16} height={16} /> Try it
                <svg className="chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
            )}
            {Playground && trying && (
              <SidePanel title="Playground" onClose={() => setTrying(false)}>
                <div className="try-panel">
                  <Playground initialCode={screen.code} />
                </div>
              </SidePanel>
            )}
          </div>
        )}
        {screen.caveat && (
          <aside className="callout">
            <strong>Where this breaks down</strong>
            <p>{inline(screen.caveat)}</p>
          </aside>
        )}
        {screen.extraContext && <p className="tag-extra">Extra context: not from your materials</p>}
      </main>
      <footer className="player-foot">
        <button className="btn primary block pressable" onClick={onNext}>Continue</button>
      </footer>
    </>
  );
}

function ExerciseView({ runId, itemRef, screen, requeued }: { runId: string; itemRef: Ref; screen: ExerciseScreen; requeued: boolean }) {
  const type = getExerciseType(screen);
  const record = useStore((s) => s.recordAnswer);
  const advance = useStore((s) => s.advance);
  const attemptsSoFar = useStore((s) => s.runs[runId]?.attempts[itemRef] ?? 0);
  const [response, setResponse] = useState<unknown>(undefined);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [attempts, setAttempts] = useState(attemptsSoFar);
  const [checking, setChecking] = useState(false);
  const [hint, setHint] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);

  const ready = useMemo(() => (type ? type.isReady(response as never, screen) : false), [type, response, screen]);

  if (!type) {
    return (
      <div className="page center">
        <p>This exercise needs the “{screen.module}” module, which isn't installed.</p>
        <button className="btn primary pressable" onClick={() => advance(runId)}>Skip it</button>
      </div>
    );
  }

  async function check(r = response) {
    if (!type || checking) return;
    setChecking(true);
    const g = await type.grade(screen, r as never);
    setChecking(false);
    const code = typeof r === 'string' ? r : undefined;
    const { attempts: n } = record(runId, itemRef, screen.conceptId, g.correct, code);
    setAttempts(n);
    setResult(g);
    navigator.vibrate?.(g.correct ? 8 : [12, 40, 12]);
  }

  function retry() {
    setResult(null);
    if (typeof response !== 'string') setResponse(undefined);
  }

  const revealed = !!result && !result.correct && attempts >= 2;
  const canRetry = !!result && !result.correct && !revealed;
  const primary = result ? (canRetry ? retry : () => advance(runId)) : ready && !type.selfGraded ? () => check() : null;
  useEnter(flagOpen ? null : primary);

  return (
    <>
      <main className="screen" aria-live="polite">
        <div className="exercise-meta">
          <span className="eyebrow">{requeued ? 'One more try' : type.label}</span>
          <span className="difficulty" aria-label={`Difficulty ${screen.difficulty} of 3`}>
            {[1, 2, 3].map((d) => (
              <i key={d} data-on={d <= screen.difficulty} />
            ))}
          </span>
        </div>
        <div className="prompt">
          <Rich text={screen.prompt} />
        </div>
        <type.Renderer
          screen={screen}
          response={response as never}
          onChange={(r: unknown) => {
            setResponse(r);
            if (type.selfGraded) check(r);
          }}
          locked={!!result || checking}
          result={result}
        />
        {hint && !result && (
          <aside className="hint" role="note">
            <BulbIcon width={18} height={18} />
            <p>{inline(screen.hint)}</p>
          </aside>
        )}
      </main>

      <footer className="player-foot" data-has-result={!!result}>
        {!type.selfGraded && (
          <div className="foot-row">
            <button className="btn ghost pressable" onClick={() => setHint((h) => !h)} aria-pressed={hint} disabled={!!result}>
              <BulbIcon width={18} height={18} /> Hint
            </button>
            <button className="btn primary grow pressable" onClick={() => check()} disabled={!ready || checking || !!result}>
              {checking ? <span className="spinner" aria-label="Checking" /> : 'Check'}
            </button>
          </div>
        )}
      </footer>

      <FeedbackSheet
        open={!!result}
        result={result}
        revealed={revealed}
        answer={revealed ? type.answer(screen) : undefined}
        explanation={screen.explanation}
        willReturn={revealed && !requeued}
        onPrimary={primary ?? (() => {})}
        primaryLabel={canRetry ? 'Try again' : 'Continue'}
        onFlag={() => setFlagOpen(true)}
      />
      <FlagSheet open={flagOpen} itemRef={itemRef} onClose={() => setFlagOpen(false)} />
    </>
  );
}

function FeedbackSheet({
  open,
  result,
  revealed,
  answer,
  explanation,
  willReturn,
  onPrimary,
  primaryLabel,
  onFlag,
}: {
  open: boolean;
  result: GradeResult | null;
  revealed: boolean;
  answer?: string;
  explanation: string;
  willReturn: boolean;
  onPrimary: () => void;
  primaryLabel: string;
  onFlag: () => void;
}) {
  // Keep the last result while the sheet slides away, so its content doesn't vanish mid-exit.
  const last = useRef<GradeResult | null>(null);
  if (result) last.current = result;
  const r = result ?? last.current;
  const verdict = r?.correct ? 'correct' : 'wrong';
  return (
    <section className="feedback" data-open={open} data-verdict={verdict} aria-hidden={!open} {...({ inert: open ? undefined : "" } as object)}>
      {r && (
        <div className="feedback-inner">
          <div className="feedback-head">
            <span className="feedback-badge" aria-hidden>{r.correct ? <CheckIcon width={18} height={18} /> : '!'}</span>
            <h2>{r.correct ? pick(['Nice work', 'Exactly right', "That's it"], explanation) : revealed ? "Here's how it works" : 'Not quite'}</h2>
            <button className="icon-btn subtle pressable" onClick={onFlag} aria-label="Flag this exercise">
              <FlagIcon width={18} height={18} />
            </button>
          </div>
          {r.feedback && <p className="feedback-why">{inline(r.feedback)}</p>}
          {r.error && <OutputPanel error={r.error} output={r.output} />}
          {!r.error && r.output !== undefined && !r.correct && !r.expected && <OutputPanel output={r.output} />}
          {!r.error && !r.correct && r.expected !== undefined && (
            <div className="compare">
              <div>
                <span className="output-label">Your output</span>
                <pre>{r.output || ' '}</pre>
              </div>
              <div>
                <span className="output-label">Expected</span>
                <pre>{r.expected}</pre>
              </div>
            </div>
          )}
          {r.correct && r.alternative && (
            <div className="answer">
              <span className="eyebrow">Another way</span>
              <pre>{r.alternative}</pre>
            </div>
          )}
          {r.fallback && <p className="feedback-note">Python didn't load, so this was checked against the model answer.</p>}
          {revealed && answer && (
            <div className="answer">
              <span className="eyebrow">Answer</span>
              <pre>{answer}</pre>
            </div>
          )}
          {(r.correct || revealed) && <p className="feedback-explain">{inline(explanation)}</p>}
          {willReturn && <p className="feedback-note">You'll see this again at the end of the lesson.</p>}
          <button className="btn block pressable" data-tone={verdict} onClick={onPrimary} tabIndex={open ? 0 : -1}>
            {primaryLabel}
          </button>
        </div>
      )}
    </section>
  );
}

function pick(list: string[], seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return list[Math.abs(h) % list.length];
}
