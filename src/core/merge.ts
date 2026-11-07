import type { Concept, Course, Session } from './types';
import type { Flag, Run } from './store';
import type { ConceptState } from './progress';

/** Everything that syncs between devices. Same shape as a backup's data, plus when it was taken. */
export interface Snapshot {
  savedAt: string;
  resets: Record<string, string>;
  xp: number;
  xpByDay: Record<string, number>;
  studyDays: string[];
  runs: Record<string, Run>;
  completed: Record<string, string>;
  concepts: Record<string, ConceptState>;
  flags: Flag[];
  savedCode: Record<string, string>;
  importedCourses: Course[];
  courseExtensions: Record<string, { sessions: Session[]; concepts: Concept[]; modules: string[] }>;
  disabledModules: Record<string, string[]>;
  dailyGoal: number | null;
  activeCourseId: string | null;
}

const later = (a = '', b = '') => (a >= b ? a : b);
const lessonOf = (ref: string) => ref.split('::')[0];

function progressOf(s: Snapshot, globalReset: string): Snapshot {
  // A copy taken before a full reset contributes no progress (its courses still count).
  if (globalReset && s.savedAt < globalReset) {
    return { ...s, xp: 0, xpByDay: {}, studyDays: [], runs: {}, completed: {}, concepts: {}, flags: [], savedCode: {} };
  }
  return s;
}

function pickRun(a: Run, b: Run): Run {
  if (!!a.finishedAt !== !!b.finishedAt) return a.finishedAt ? a : b;
  if (a.finishedAt && b.finishedAt) return a.finishedAt >= b.finishedAt ? a : b;
  if (a.startedAt !== b.startedAt) return a.startedAt > b.startedAt ? a : b;
  return a.index >= b.index ? a : b;
}

function mergeSessions(a: Session[], b: Session[]): Session[] {
  const out = a.map((s) => {
    const other = b.find((x) => x.id === s.id);
    return other && (other.addedAt ?? '') > (s.addedAt ?? '') ? other : s;
  });
  return [...out, ...b.filter((x) => !a.some((s) => s.id === x.id))];
}

function mergeConcepts(a: Concept[], b: Concept[]): Concept[] {
  return [...a, ...b.filter((k) => !a.some((x) => x.id === k.id))];
}

/**
 * Combines this device's progress with the copy saved to the account. Nothing is lost:
 * XP per day, study days and completed lessons are combined, the most recent state of each
 * idea and lesson wins, and courses and sessions from both sides are kept. Deliberate resets
 * on either side are respected. Settings follow this device.
 */
export function mergeSnapshots(local: Snapshot, remote: Snapshot): Snapshot {
  const resets: Record<string, string> = { ...remote.resets };
  for (const [k, t] of Object.entries(local.resets)) resets[k] = later(resets[k], t);
  const L = progressOf(local, resets['*'] ?? '');
  const R = progressOf(remote, resets['*'] ?? '');

  const xpByDay: Record<string, number> = { ...R.xpByDay };
  for (const [d, n] of Object.entries(L.xpByDay)) xpByDay[d] = Math.max(xpByDay[d] ?? 0, n);

  const runs: Record<string, Run> = { ...R.runs };
  for (const [id, run] of Object.entries(L.runs)) runs[id] = runs[id] ? pickRun(run, runs[id]) : run;

  const completed: Record<string, string> = { ...R.completed };
  for (const [id, t] of Object.entries(L.completed)) completed[id] = later(completed[id], t);

  const concepts: Record<string, ConceptState> = { ...R.concepts };
  for (const [id, c] of Object.entries(L.concepts)) {
    const o = concepts[id];
    concepts[id] = !o || (c.updatedAt ?? '') > (o.updatedAt ?? '') || ((c.updatedAt ?? '') === (o.updatedAt ?? '') && c.attempts >= o.attempts) ? c : o;
  }

  const flags = new Map<string, Flag>();
  for (const f of [...R.flags, ...L.flags]) if (!flags.has(f.ref) || f.at > flags.get(f.ref)!.at) flags.set(f.ref, f);

  const importedCourses = L.importedCourses.map((c) => {
    const o = R.importedCourses.find((x) => x.id === c.id);
    return o ? { ...c, modules: [...new Set([...c.modules, ...o.modules])], concepts: mergeConcepts(c.concepts, o.concepts), sessions: mergeSessions(c.sessions, o.sessions) } : c;
  });
  for (const c of R.importedCourses) if (!importedCourses.some((x) => x.id === c.id)) importedCourses.push(c);

  const courseExtensions = { ...R.courseExtensions };
  for (const [id, e] of Object.entries(L.courseExtensions)) {
    const o = courseExtensions[id];
    courseExtensions[id] = o
      ? { sessions: mergeSessions(e.sessions, o.sessions), concepts: mergeConcepts(e.concepts, o.concepts), modules: [...new Set([...e.modules, ...o.modules])] }
      : e;
  }

  const merged: Snapshot = {
    savedAt: later(local.savedAt, remote.savedAt),
    resets,
    xpByDay,
    xp: Object.values(xpByDay).reduce((a, b) => a + b, 0),
    studyDays: [...new Set([...R.studyDays, ...L.studyDays])].sort(),
    runs,
    completed,
    concepts,
    flags: [...flags.values()],
    savedCode: { ...R.savedCode, ...L.savedCode },
    importedCourses,
    courseExtensions,
    disabledModules: local.disabledModules,
    dailyGoal: local.dailyGoal,
    activeCourseId: local.activeCourseId,
  };
  return applyResets(merged);
}

/** Drops anything recorded before a lesson or concept was deliberately reset. */
function applyResets(s: Snapshot): Snapshot {
  const lessonResets = Object.entries(s.resets).filter(([k]) => k !== '*' && !k.startsWith('c:'));
  if (!lessonResets.length && !Object.keys(s.resets).some((k) => k.startsWith('c:'))) return s;
  const resetAt = Object.fromEntries(lessonResets);
  const stale = (lessonId: string, at: string) => resetAt[lessonId] !== undefined && at < resetAt[lessonId];
  const runs = Object.fromEntries(Object.entries(s.runs).filter(([, r]) => !r.queue.some((ref) => stale(lessonOf(ref), r.startedAt))));
  const completed = Object.fromEntries(Object.entries(s.completed).filter(([id, t]) => !stale(id, t)));
  const savedCode = Object.fromEntries(Object.entries(s.savedCode).filter(([ref]) => resetAt[lessonOf(ref)] === undefined || completed[lessonOf(ref)]));
  const flags = s.flags.filter((f) => !stale(lessonOf(f.ref), f.at));
  const concepts = Object.fromEntries(Object.entries(s.concepts).filter(([id, c]) => !s.resets[`c:${id}`] || (c.updatedAt ?? '') > s.resets[`c:${id}`]));
  return { ...s, runs, completed, savedCode, flags, concepts };
}
