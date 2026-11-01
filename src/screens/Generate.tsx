import { useEffect, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { generator, GeneratorError, newSessionId, type JobState, type Outline, type UploadResult } from '../core/generator';
import { checkImport, verifyCode } from '../core/importer';
import { getModule } from '../core/registry';
import { python } from '../runner/python';
import type { Course } from '../core/types';
import { go, href } from '../ui/router';
import { CheckIcon, CloseIcon } from '../ui/Icons';

type Step =
  | { kind: 'uploading'; names: string[] }
  | { kind: 'outlining'; upload: UploadResult }
  | { kind: 'review'; upload: UploadResult; outline: Outline }
  | { kind: 'job'; jobId: string }
  | { kind: 'error'; message: string };

/**
 * Upload → outline review → generation → in-browser verification → add.
 * The outline is the cheap checkpoint: nothing expensive runs until it's approved.
 */
export function Generate({ files, onReset }: { files: File[] | null; onReset: () => void }) {
  const cfg = useStore((s) => s.generator);
  const pending = useStore((s) => s.pendingJob);
  const setPending = useStore((s) => s.setPendingJob);
  const [step, setStep] = useState<Step | null>(pending ? { kind: 'job', jobId: pending.id } : null);
  const started = useRef<File[] | null>(null);

  useEffect(() => {
    if (!files || started.current === files) return;
    started.current = files;
    (async () => {
      try {
        setStep({ kind: 'uploading', names: files.map((f) => f.name) });
        const upload = await generator.upload(cfg, files);
        setStep({ kind: 'outlining', upload });
        const outline = await generator.outline(cfg, upload.materialsId, newSessionId());
        setStep({ kind: 'review', upload, outline });
      } catch (e) {
        setStep({ kind: 'error', message: e instanceof GeneratorError ? e.message : 'Something went wrong while reading your materials.' });
      }
    })();
  }, [files, cfg]);

  if (!step) return null;

  if (step.kind === 'uploading' || step.kind === 'outlining') {
    return (
      <section className="card">
        <span className="eyebrow">{step.kind === 'uploading' ? 'Step 1 of 3' : 'Step 2 of 3'}</span>
        <h2 className="card-title">{step.kind === 'uploading' ? 'Reading your materials' : 'Planning the lessons'}</h2>
        <div className="row gap-s muted small">
          <span className="spinner" aria-hidden />
          {step.kind === 'uploading' ? step.names.join(', ') : 'Proposing lessons and concepts. This takes about a minute.'}
        </div>
      </section>
    );
  }

  if (step.kind === 'error') {
    return (
      <section className="card">
        <p className="problems">{step.message}</p>
        <button className="btn secondary pressable" onClick={onReset}>Start over</button>
      </section>
    );
  }

  if (step.kind === 'review') {
    return (
      <OutlineReview
        upload={step.upload}
        initial={step.outline}
        onCancel={onReset}
        onApprove={async (outline, modules) => {
          try {
            const job = await generator.start(cfg, step.upload.materialsId, outline, modules);
            setPending({ id: job.id, title: outline.title });
            setStep({ kind: 'job', jobId: job.id });
          } catch (e) {
            setStep({ kind: 'error', message: e instanceof GeneratorError ? e.message : 'Generation could not start.' });
          }
        }}
      />
    );
  }

  return (
    <JobProgress
      jobId={step.jobId}
      onFinished={() => {
        setPending(null);
        onReset();
      }}
    />
  );
}

function OutlineReview({ upload, initial, onApprove, onCancel }: { upload: UploadResult; initial: Outline; onApprove: (o: Outline, modules: string[]) => void; onCancel: () => void }) {
  const [outline, setOutline] = useState(initial);
  const [modules, setModules] = useState(initial.modules);
  const [busy, setBusy] = useState(false);
  const skipped = Object.entries(initial.skipped ?? {});

  const editLesson = (id: string, title: string) => setOutline((o) => ({ ...o, lessons: o.lessons.map((l) => (l.id === id ? { ...l, title } : l)) }));
  const removeLesson = (id: string) => setOutline((o) => ({ ...o, lessons: o.lessons.filter((l) => l.id !== id) }));
  const removeConcept = (lid: string, cid: string) =>
    setOutline((o) => ({ ...o, lessons: o.lessons.map((l) => (l.id === lid ? { ...l, concepts: l.concepts.filter((c) => c.id !== cid) } : l)) }));
  const valid = outline.lessons.length > 0 && outline.lessons.every((l) => l.title.trim() && l.concepts.length > 0);

  return (
    <section className="card outline">
      <span className="eyebrow">Step 2 of 3 · Check the outline</span>
      <input className="title-input" value={outline.title} onChange={(e) => setOutline({ ...outline, title: e.target.value })} aria-label="Session title" />
      <p className="muted small">{outline.summary}</p>

      {outline.conflicts.length > 0 && (
        <div className="callout">
          <strong>Things in your materials that look wrong or out of date</strong>
          <ul className="plain-list">
            {outline.conflicts.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
          <p className="small">Lessons will follow the materials. Check these with your course.</p>
        </div>
      )}
      {(skipped.length > 0 || upload.errors.length > 0) && (
        <p className="muted small">
          {skipped.map(([f, pages]) => `Skipped ${pages.join(', ')} of ${f} (no readable text). `).join('')}
          {upload.errors.join(' ')}
        </p>
      )}
      {outline.prerequisites.length > 0 && <p className="muted small">Assumes you know: {outline.prerequisites.join(', ')}.</p>}

      <ol className="outline-edit">
        {outline.lessons.map((l) => (
          <li key={l.id} data-kind={l.kind}>
            <div className="row gap-s">
              <input className="lesson-input" value={l.title} onChange={(e) => editLesson(l.id, e.target.value)} aria-label="Lesson title" />
              <button className="icon-btn subtle pressable" onClick={() => removeLesson(l.id)} aria-label={`Remove ${l.title}`}>
                <CloseIcon width={16} height={16} />
              </button>
            </div>
            {l.kind === 'project' && <span className="chip">Mini project</span>}
            <ul className="chips">
              {l.concepts.map((c) => (
                <li key={c.id} className="chip removable" title={c.definition}>
                  {c.name}
                  <button onClick={() => removeConcept(l.id, c.id)} aria-label={`Remove ${c.name}`}>×</button>
                </li>
              ))}
            </ul>
            {l.concepts.length === 0 && <small className="bad-text">Needs at least one concept, or remove the lesson.</small>}
          </li>
        ))}
      </ol>

      <div className="module-group">
        <strong className="small">Modules</strong>
        {['core', 'python'].map((m) => (
          <label key={m} className="toggle-row">
            <span>
              {getModule(m)?.name}
              <small className="muted">{m === 'core' ? 'Always on' : getModule(m)?.description}</small>
            </span>
            <input
              type="checkbox"
              className="switch"
              checked={modules.includes(m)}
              disabled={m === 'core'}
              onChange={() => setModules((ms) => (ms.includes(m) ? ms.filter((x) => x !== m) : [...ms, m]))}
            />
          </label>
        ))}
      </div>

      <p className="muted small">
        Lessons are written from your materials, and every code answer is run to check it before you see it.
        {initial.costUsd ? ` Planning cost about $${initial.costUsd.toFixed(2)}.` : ''}
      </p>
      <div className="row gap-s">
        <button className="btn ghost pressable" onClick={onCancel}>Cancel</button>
        <button
          className="btn primary grow pressable"
          disabled={!valid || busy}
          onClick={() => {
            setBusy(true);
            onApprove(outline, modules);
          }}
        >
          {busy ? <span className="spinner" aria-label="Starting" /> : `Write ${outline.lessons.length} lessons`}
        </button>
      </div>
    </section>
  );
}

function JobProgress({ jobId, onFinished }: { jobId: string; onFinished: () => void }) {
  const cfg = useStore((s) => s.generator);
  const courses = useStore((s) => s.importedCourses);
  const importCourse = useStore((s) => s.importCourse);
  const addSession = useStore((s) => s.addSession);
  const [job, setJob] = useState<JobState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<{ course: Course; problems: string[] } | null>(null);
  const [target, setTarget] = useState<string>('new');

  // Poll while the job runs. Leaving the screen is fine: the job id is saved.
  useEffect(() => {
    let alive = true;
    let timer: number;
    const tick = async () => {
      try {
        const j = await generator.job(cfg, jobId);
        if (!alive) return;
        setJob(j);
        setError(null);
        if (j.status === 'running' || j.status === 'queued') timer = window.setTimeout(tick, 2500);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof GeneratorError ? e.message : 'Lost contact with the generator.');
        timer = window.setTimeout(tick, 8000);
      }
    };
    tick();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [cfg, jobId]);

  // Check the finished session again here, by running the code in the browser.
  useEffect(() => {
    if (job?.status !== 'done' || !job.session || checked) return;
    (async () => {
      const result = checkImport(job.session, 'Generated session');
      if (!result.course) return setChecked({ course: null as never, problems: result.problems });
      const found = result.problems.length ? null : await verifyCode(result.course, (c, t) => python.run(c, t));
      setChecked({ course: result.course, problems: result.problems.length ? result.problems : found ?? [] });
    })();
  }, [job, checked]);

  function add() {
    if (!checked?.course) return;
    const session = checked.course.sessions[0];
    const raw = job!.session as { modules?: string[] };
    if (target === 'new') {
      importCourse({ ...checked.course, id: 'gen-' + session.id, title: session.title, subject: session.title, description: session.summary });
    } else {
      addSession(target, session, checked.course.concepts, raw.modules ?? checked.course.modules);
    }
    onFinished();
    go('path');
  }

  const lessons = job ? Object.entries(job.lessons) : [];
  const done = lessons.filter(([, l]) => l.state === 'done' || l.state === 'dropped').length;

  return (
    <section className="card">
      <span className="eyebrow">Step 3 of 3 · Writing lessons</span>
      <h2 className="card-title">{job?.status === 'done' ? 'Lessons ready' : job?.status === 'failed' ? 'Generation stopped' : `Writing lesson ${Math.min(done + 1, lessons.length || 1)} of ${lessons.length || '…'}`}</h2>
      {error && <p className="problems">{error}</p>}
      <ul className="job-list">
        {lessons.map(([id, l]) => (
          <li key={id} data-state={l.state}>
            <span className="job-dot" aria-hidden>
              {l.state === 'done' ? <CheckIcon width={14} height={14} strokeWidth={2.6} /> : l.state === 'drafting' ? <span className="spinner small-spin" /> : null}
            </span>
            <span>{l.title}</span>
            <small className="muted">{l.state === 'drafting' ? 'Writing and checking' : l.state === 'dropped' ? 'Nothing passed the checks' : l.state === 'done' ? 'Verified' : ''}</small>
          </li>
        ))}
      </ul>
      {job && job.log.length > 0 && (
        <details className="brief">
          <summary>What the checks found ({job.log.length})</summary>
          <pre>{job.log.join('\n')}</pre>
        </details>
      )}
      {job && <p className="muted small">Cost so far: about ${job.costUsd.toFixed(2)}. You can leave this screen; it keeps going.</p>}

      {job?.status === 'failed' && (
        <>
          <p className="problems">{job.error}</p>
          <div className="row gap-s">
            <button className="btn ghost pressable" onClick={onFinished}>Discard</button>
            <button className="btn primary grow pressable" onClick={async () => setJob(await generator.resume(cfg, jobId).catch(() => job))}>
              Resume from lesson {done + 1}
            </button>
          </div>
        </>
      )}

      {job?.status === 'done' && !checked && (
        <p className="row gap-s muted small"><span className="spinner" aria-hidden /> Running every code answer once more on this device…</p>
      )}
      {checked && checked.problems.length > 0 && (
        <div className="problems">
          <strong>{checked.problems.length} problem{checked.problems.length === 1 ? '' : 's'} found, so this wasn't added</strong>
          <ul>
            {checked.problems.slice(0, 8).map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      {checked && checked.problems.length === 0 && (
        <>
          <p className="ok-note">Every exercise passed its checks.</p>
          <label className="field">
            <span>Add to</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="new">A new course</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </label>
          <button className="btn primary block pressable" onClick={add}>Add to my path</button>
        </>
      )}
    </section>
  );
}

export function GeneratorNotice() {
  return (
    <p className="callout">
      To turn PDFs, notes and notebooks into lessons, connect the lesson generator in <a href={href('settings')}>Settings</a>. Until then, you can add a lesson file (.json).
    </p>
  );
}
