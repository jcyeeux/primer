#!/usr/bin/env node
/**
 * Verify step for lesson content. Runs every Python snippet, answer key and hidden
 * test with the same harness the app uses, and checks the core lesson rules.
 *   node scripts/verify-content.mjs [file.json ...]   (defaults to src/content/*.json)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPyodide } from 'pyodide';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : readdirSync(join(root, 'src/content')).filter((f) => f.endsWith('.json')).map((f) => join(root, 'src/content', f));

const py = await loadPyodide();
py.runPython(readFileSync(join(root, 'public/py-harness.py'), 'utf8'));
const harness = py.globals.get('_primer_run');
const run = (code, tests) => JSON.parse(harness(code, tests ? JSON.stringify(tests) : ''));
const norm = (s) => s.replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n+$/, '');

let problems = 0;
let checked = 0;
const fail = (where, msg) => {
  problems++;
  console.error(`  ✗ ${where}: ${msg}`);
};

for (const file of files) {
  const course = JSON.parse(readFileSync(file, 'utf8'));
  console.log(`\n${course.title}`);
  const conceptIds = new Set(course.concepts.map((c) => c.id));
  const seen = new Set();
  for (const session of course.sessions) {
    for (const lesson of session.lessons) {
      let prevConcept = false;
      for (const s of lesson.screens) {
        const where = `${lesson.id}/${s.id}`;
        checked++;
        if (seen.has(s.id)) fail(where, 'duplicate screen id');
        seen.add(s.id);
        if (!conceptIds.has(s.conceptId)) fail(where, `unknown concept ${s.conceptId}`);
        if (s.type === 'concept') {
          if (prevConcept) fail(where, 'two concept screens in a row');
          prevConcept = true;
          if (s.code && course.modules.includes('python')) {
            const r = run(s.code);
            if (r.error) fail(where, `example code fails: ${r.error.type}: ${r.error.message}`);
          }
          continue;
        }
        prevConcept = false;
        for (const f of ['prompt', 'hint', 'explanation']) if (!s[f]) fail(where, `missing ${f}`);
        const d = s.data;
        if (s.module !== 'python') {
          if (['choice', 'scenario'].includes(s.exerciseType) && !d.options?.[d.answer]) fail(where, 'answer key points at no option');
          continue;
        }
        switch (s.exerciseType) {
          case 'predict': {
            const r = run(d.code);
            if (r.error) { fail(where, `code fails: ${r.error.type}`); break; }
            const out = norm(r.stdout);
            if (norm(d.options[d.answer].text) !== out) fail(where, `answer key "${d.options[d.answer].text}" but code prints "${out}"`);
            d.options.forEach((o, i) => { if (i !== d.answer && norm(o.text) === out) fail(where, `wrong option ${i} matches real output`); });
            break;
          }
          case 'write':
          case 'fix-bug': {
            const good = run(d.solution, d.tests);
            if (good.tests.failures.length) fail(where, `solution fails its tests: ${good.tests.failures.join('; ')}${good.error ? ` (${good.error.type})` : ''}`);
            if (d.tests.stdout == null) fail(where, 'needs tests.stdout: output is how answers are judged');
            if (s.exerciseType === 'fix-bug' || (d.starter ?? '').trim()) {
              const st = run(d.starter ?? '', d.tests);
              if (!st.error && st.tests.stdoutOk !== false) fail(where, 'starter already prints the expected output');
            }
            break;
          }
          case 'tap-fill': {
            let i = 0;
            const code = d.code.replace(/___/g, () => d.answer[i++]);
            const r = run(code);
            if (r.error) fail(where, `filled code fails: ${r.error.type}: ${r.error.message}`);
            if (!d.answer.every((a) => d.tokens.includes(a))) fail(where, 'answer token missing from bank');
            break;
          }
          case 'reorder': {
            const r = run(d.lines.join('\n'));
            if (r.error) fail(where, `lines fail in order: ${r.error.type}`);
            break;
          }
        }
      }
    }
  }
}

console.log(`\n${checked} screens checked, ${problems} problem${problems === 1 ? '' : 's'}.`);
process.exit(problems ? 1 : 0);
