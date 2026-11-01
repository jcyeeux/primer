import { useState, type DragEvent } from 'react';
import { checkImport, generatorBrief, verifyCode, type ImportCheck } from '../core/importer';
import { python } from '../runner/python';
import { useStore } from '../core/store';
import { getModule } from '../core/registry';
import { go } from '../ui/router';
import { UploadIcon } from '../ui/Icons';
import { Generate, GeneratorNotice } from './Generate';

export function Import() {
  const importCourse = useStore((s) => s.importCourse);
  const generatorUrl = useStore((s) => s.generator.url);
  const pendingJob = useStore((s) => s.pendingJob);
  const [materials, setMaterials] = useState<File[] | null>(null);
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
      setNote("That file isn't valid JSON, so it couldn't be read.");
      return;
    }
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

  return (
    <div className="page">
      <header className="page-head">
        <h1>Add materials</h1>
        <p className="muted">Add a session's materials. You check the proposed outline before any lessons are written, and nothing is saved until you approve.</p>
      </header>

      <label className="dropzone pressable" data-dragging={dragging} onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
        <UploadIcon width={28} height={28} />
        <strong>Drop a file or tap to choose</strong>
        <small className="muted">PDF (slides exported as PDF too), .md, .txt and .ipynb. Or a lesson file (.json).</small>
        <input
          type="file"
          multiple
          accept=".json,.pdf,.md,.markdown,.txt,.ipynb"
          onChange={(e) => {
            const list = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (list.length) readAll(list);
          }}
        />
      </label>

      {note && <p className="callout">{note}</p>}
      {needsGenerator && <GeneratorNotice />}
      {(materials || pendingJob) && <Generate files={materials} onReset={() => setMaterials(null)} />}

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
            <p className="muted small">Running every code answer to check it… {verifying.done}/{verifying.total}</p>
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
              {codeCheck === 'passed' ? 'Every exercise passed its checks, and every code answer was run and confirmed.' : codeCheck === 'skipped' ? "Exercises passed their checks. Python couldn't load, so code answers weren't run yet." : 'Every exercise passed its checks.'}
            </p>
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
              Approve and add
            </button>
          </div>
        </section>
      )}

      {!generatorUrl && <section className="card soft">
        <h2 className="card-title">No generator connected?</h2>
        <p className="muted small">Copy this brief into a chat with your course materials attached. It describes exactly the file Primer expects. Before you approve, every code answer in it is run here to confirm it's right.</p>
        <button className="btn secondary small pressable" onClick={copyBrief}>{copied ? 'Copied' : 'Copy the brief'}</button>
        <details className="brief">
          <summary>Show the brief</summary>
          <pre>{generatorBrief()}</pre>
        </details>
      </section>}
    </div>
  );
}
