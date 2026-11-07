import type { CodeTests, Course, ExerciseScreen, Session } from './types';
import type { RunResult } from '../runner/python';
import { moduleList, validateScreen } from './registry';

export interface ImportCheck {
  course: Course | null;
  problems: string[];
  modulesUsed: string[];
}

/**
 * Checks a lesson file before it's saved: shape, module schemas, and the
 * "never two concept screens in a row" rule. Accepts a whole course or one session.
 */
export function checkImport(raw: unknown, fileName: string): ImportCheck {
  const problems: string[] = [];
  const data = raw as Partial<Course> & Partial<Session>;
  let course: Course;
  if (Array.isArray(data?.sessions)) {
    course = {
      id: data.id ?? slug(data.title ?? fileName),
      title: data.title ?? fileName,
      subject: data.subject ?? 'Imported',
      description: data.description ?? '',
      modules: data.modules ?? [],
      concepts: data.concepts ?? [],
      sessions: data.sessions as Session[],
    };
  } else if (Array.isArray(data?.lessons)) {
    const session = data as Session;
    course = {
      id: slug(session.title ?? fileName),
      title: session.title ?? fileName,
      subject: 'Imported',
      description: session.summary ?? '',
      modules: [],
      concepts: (raw as { concepts?: Course['concepts'] }).concepts ?? [],
      sessions: [{ ...session, id: session.id ?? 's1', version: session.version ?? 1, sourceFiles: session.sourceFiles ?? [fileName] }],
    };
  } else {
    return { course: null, problems: ["This file doesn't look like a Primer course or session (no sessions or lessons found)."], modulesUsed: [] };
  }

  const used = new Set<string>();
  const known = new Set(moduleList.map((m) => m.id));
  const conceptIds = new Set(course.concepts.map((c) => c.id));
  for (const session of course.sessions) {
    if (!Array.isArray(session.lessons) || !session.lessons.length) problems.push(`${session.title ?? session.id}: has no lessons.`);
    for (const lesson of session.lessons ?? []) {
      if (!lesson.screens?.length) {
        problems.push(`${lesson.id}: has no screens.`);
        continue;
      }
      lesson.screens.forEach((s, i) => {
        problems.push(...validateScreen(s));
        if (s.type === 'exercise') used.add(s.module);
        if (s.type === 'concept' && lesson.screens[i + 1]?.type === 'concept') problems.push(`${s.id}: two concept screens in a row.`);
        if (s.conceptId && !conceptIds.has(s.conceptId)) {
          // Missing glossary entries are filled in rather than rejected.
          course.concepts.push({ id: s.conceptId, name: s.conceptId.replace(/^c-/, '').replace(/-/g, ' '), definition: '', firstTaughtIn: lesson.id });
          conceptIds.add(s.conceptId);
        }
      });
      lesson.conceptIds ??= [...new Set(lesson.screens.map((s) => s.conceptId))];
    }
  }
  for (const m of used) if (!known.has(m)) problems.push(`Uses a module that isn't installed: ${m}.`);
  course.modules = [...new Set([...course.modules, 'core', ...used])].filter((m) => known.has(m));
  return { course, problems, modulesUsed: [...used] };
}

const slug = (s: string) => 'imp-' + s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

/** The brief for whoever (or whatever) writes lessons until the generation service exists. */
export function generatorBrief(): string {
  const types = moduleList.map((m) => `- ${m.id}: ${Object.keys(m.types).join(', ')}\n  ${m.guidance.replace(/\n/g, '\n  ')}`).join('\n');
  return `Turn the attached course materials into a Primer session file (JSON).

Rules
- Assume zero prior knowledge. Plain language first, then the term. Define every term on first use.
- 3–6 lessons, then a mini project lesson ("kind": "project").
- The session "summary" is one short, plain sentence.
- Lesson "summary" stays empty, except the project's: one short sentence starting with a verb ("Create a program to analyse sales data using Python.").
- Screens alternate: a concept screen (2–4 sentences, one tiny example) is always followed by an exercise. Never two concept screens in a row.
- Inside a lesson, go from recognition (tap, reorder, predict) to production (write the code).
- Every exercise has a hint, an explanation, and a "why" for each option. Stick to the materials.

Shape
{ "title", "summary", "concepts": [{ "id", "name", "definition", "firstTaughtIn" }],
  "lessons": [{ "id", "title", "summary", "kind"?, "conceptIds", "screens": [
    { "id", "type": "concept", "conceptId", "title", "body", "code"?, "caveat"? },
    { "id", "type": "exercise", "module", "exerciseType", "conceptId", "difficulty": 1-3,
      "prompt", "hint", "explanation", "data": { ...depends on type } } ] }] }

Exercise data
- choice / scenario: { "scenario"?, "options": [{ "text", "why" }], "answer": index }
- match: { "pairs": [[left, right], ...] }      - order: { "steps": [in correct order] }
- fill: { "text": "with ___ blanks", "answers": [[accepted, ...], ...] }   - flashcard: { "front", "back" }
- tap-fill: { "code": "with ___ slots", "tokens": [...], "answer": [token per slot] }
- reorder: { "lines": [in correct order] }     - predict: { "code", "options", "answer" }
- fix-bug / write: { "starter", "solution", "tests": { "stdout", "requirements"?: [{ "code", "message" }] } }
  The learner sees a "To pass" list: the expected output plus each requirement's message, and only these count.
  "stdout" is required. Add a requirement only when a method is the point; write the message as an instruction
  ("Convert price with float()"). Its code runs after the learner's code; uses("float") checks for a call.

Modules
${types}`;
}

/**
 * The verify step, run in the browser: every predict answer key must match what
 * the code really prints, every solution must pass its tests, and every buggy
 * starter must fail them. Returns problems, or null if Python can't run here.
 */
export async function verifyCode(course: Course, run: (code: string, tests?: CodeTests) => Promise<RunResult | null>, onProgress?: (done: number, total: number) => void): Promise<string[] | null> {
  const screens = course.sessions.flatMap((s) => s.lessons.flatMap((l) => l.screens)).filter((s): s is ExerciseScreen<any> => s.type === 'exercise' && s.module === 'python');
  const problems: string[] = [];
  const norm = (t: string) => t.replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').replace(/\n+$/, '');
  let done = 0;
  for (const s of screens) {
    const d = s.data;
    if (s.exerciseType === 'predict') {
      const r = await run(d.code);
      if (!r) return null;
      if (r.error) problems.push(`${s.id}: the code fails with ${r.error.type}.`);
      else if (norm(d.options[d.answer].text) !== norm(r.stdout)) problems.push(`${s.id}: the answer key says “${d.options[d.answer].text}” but the code prints “${norm(r.stdout)}”.`);
    } else if (s.exerciseType === 'write' || s.exerciseType === 'fix-bug') {
      const good = await run(d.solution, d.tests);
      if (!good) return null;
      if (good.tests?.failures.length) problems.push(`${s.id}: the model solution fails its own tests.`);
      if (s.exerciseType === 'fix-bug') {
        const bad = await run(d.starter, d.tests);
        if (bad && !bad.tests?.failures.length) problems.push(`${s.id}: the “buggy” starter already passes.`);
      }
    }
    onProgress?.(++done, screens.length);
  }
  return problems;
}
