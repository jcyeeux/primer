import { useState, type DragEvent } from 'react';
import { checkImport, generatorBrief, verifyCode, type ImportCheck } from '../core/importer';
import { python } from '../runner/python';
import { useStore } from '../core/store';
import { getModule } from '../core/registry';
import { go } from '../ui/router';
import { UploadIcon } from '../ui/Icons';
import { Generate, GeneratorNotice } from './Generate';
import { useActiveCourse, useCourses } from '../core/content';

export function Import() {
  const importCourse = useStore((s) => s.importCourse);
  const generatorUrl = useStore((s) => s.generator.url);
  const pendingJob = useStore((s) => s.pendingJob);
  const [materials, setMaterials] = useState<File[] | null>(null);
  const courses = useCourses();
  const active = useActiveCourse();
  const [targetId, setTargetId] = useState(active.id);
  const [needsGenerator, setNeedsGenerator] = useState(false);
  const [check, setCheck] = useState<ImportCheck | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [verifying, setVerifying] = useState<{ done: number; total: number } | null>(null);
  const [codeCheck, setCodeCheck] = useState<'passed' | 'skipped' | null>(null);

  async function readAll(list: File[]) {
    setNote(null);
    setCheck(null);
    setNeedsGenerator(false);
    const lessonFile = list.find((f) => f.name.endsWith('.json'));
    if (lessonFile) return read(lessonFile);
    if (!generatorUrl) return setNeedsGenerator(true);
    setMaterials(list);
  }

  async function read(file: File) {
    let result: ImportCheck;
    try {
      result = checkImport(JSON.parse(await file.text()), file.name.replace(/\.json$/, ''));
    } catch {
      setNote("This file isn't valid JSON.");
      return;
    }
    // Remember which file each session came from, so Settings can list it.
    result.course?.sessions.forEach((x) => {
      if (!x.sourceFiles?.length || x.sourceFiles[0] === file.name.replace(/\.json$/, '')) x.sourceFiles = [file.name];
    });
    setCheck(result);
    setCodeCheck(null);
    if (!result.course || result.problems.length || !result.modulesUsed.includes('python')) return;
    // Verify step: run every answer key and hidden test before anything is saved.
    setVerifying({ done: 0, total: 1 });
    const found = await verifyCode(result.course, (c, t) => python.run(c, t), (done, total) => setVerifying({ done, total }));
    setVerifying(null);
    if (found === null) setCodeCheck('skipped');
    else if (found.length) setCheck({ ...result, problems: found });
    else setCodeCheck('passed');
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const list = Array.from(e.dataTransfer.files);
    if (list.length) readAll(list);
  }

  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(generatorBrief());
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard can be blocked; the text is still selectable below */
    }
  }

  const course = check?.course;
  // Sessions this file would replace: the same session imported before. Their progress resets.
  const existing = course ? courses.find((c) => c.id === course.id) : undefined;
  const replacing = course && existing ? existing.sessions.filter((x) => course.sessions.some((n) => n.id === x.id)) : [];

  return (
    <div className="page">
      <header className="page-head">
        <h1>Add materials</h1>
      </header>

      {generatorUrl && !materials && !pendingJob && (
        <label className="field">
          <span>Continue</span>
          <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.title}</option>
            ))}
            <option value="new">A new course</option>
          </select>
        </label>
      )}

      <label className="dropzone pressable" data-dragging={dragging} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
        <UploadIcon width={28} height={28} />
        <strong>Drop files or tap to choose</strong>
        <small className="muted">PDF, .py, .ipynb, .md, .txt or a .json lesson file</small>
        <input
          type="file"
          multiple
          accept=".json,.pdf,.md,.markdown,.txt,.ipynb,.py"
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (list.length) readAll(list);
          }}
        />
      </label>

      {note && <p className="callout">{note}</p>}
      {needsGenerator && <GeneratorNotice />}
      {(materials || pendingJob) && <Generate files={materials} targetId={targetId} onReset={() => setMaterials(null)} />}

      {course && (
        <section className="card outline">
          <span className="eyebrow">Proposed outline</span>
          <h2 className="card-title">{course.title}</h2>
          <div className="chips">
            {course.modules.map((m) => (
              <span key={m} className="chip">{getModule(m)?.name ?? m}</span>
            ))}
          </div>
          {course.sessions.map((s) => (
            <div key={s.id} className="outline-session">
              <strong>{s.title}</strong>
              <ol>
                {s.lessons.map((l) => (
                  <li key={l.id}>
                    {l.title}
                    <small className="muted"> · {l.screens.length} screens · {(l.conceptIds ?? []).map((id) => course.concepts.find((c) => c.id === id)?.name ?? id).join(', ')}</small>
                  </li>
                ))}
              </ol>
            </div>
          ))}
          {verifying ? (
            <p className="muted small">Checking code answers… {verifying.done}/{verifying.total}</p>
          ) : check.problems.length > 0 ? (
            <div className="problems">
              <strong>{check.problems.length} {check.problems.length === 1 ? 'problem needs' : 'problems need'} fixing before this can be used</strong>
              <ul>
                {check.problems.slice(0, 12).map((p, i) => (
                  <li key={i}>{p}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="ok-note">
              {codeCheck === 'skipped' ? "Checks passed. Python didn't load, so code answers weren't run." : 'All checks passed.'}
            </p>
          )}
          {replacing.length > 0 && (
            <p className="callout">Replaces {replacing.map((x) => x.title).join(', ')} and resets {replacing.length === 1 ? 'its' : 'their'} progress.</p>
          )}
          <div className="row gap-s">
            <button className="btn ghost pressable" onClick={() => setCheck(null)}>Discard</button>
            <button
              className="btn primary grow pressable"
              disabled={check.problems.length > 0 || !!verifying}
              onClick={() => {
                importCourse(course);
                go('path');
              }}
            >
              {replacing.length ? 'Replace' : 'Approve and add'}
            </button>
          </div>
        </section>
      )}

      {!generatorUrl && <section className="card soft">
        <h2 className="card-title">No generator connected?</h2>
        <p className="muted small">Paste this brief into a chat with your materials attached to get a lesson file.</p>
        <button className="btn secondary small pressable" onClick={copyBrief}>{copied ? 'Copied' : 'Copy brief'}</button>
        <details className="brief">
          <summary>Show the brief</summary>
          <pre>{generatorBrief()}</pre>
        </details>
      </section>}
    </div>
  );
}
