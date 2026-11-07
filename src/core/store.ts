import { create } from 'zustand';
import sample from '../content/sample-course.json';
import { createJSONStorage, persist } from 'zustand/middleware';
import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import type { Concept, Course, Session } from './types';
import type { GeneratorConfig } from './generator';
import { dayKey } from './dates';
import { XP, updateConcept, type ConceptState } from './progress';

/** A ref points at one screen: "lessonId::screenId". */
export type Ref = string;
export const ref = (lessonId: string, screenId: string): Ref => `${lessonId}::${screenId}`;
export const splitRef = (r: Ref) => {
  const [lessonId, screenId] = r.split('::');
  return { lessonId, screenId };
};

export interface Run {
  /** A lesson id, or "review" / "warmup". */
  id: string;
  kind: 'lesson' | 'review' | 'warmup';
  queue: Ref[];
  index: number;
  attempts: Record<Ref, number>;
  /** Items that were missed twice and sent to the end of the queue. */
  requeued: Ref[];
  /** First-try result per item. */
  firstTry: Record<Ref, boolean>;
  xp: number;
  startedAt: string;
  finishedAt?: string;
}

export interface Flag {
  ref: Ref;
  reason: 'wrong' | 'unclear' | 'too-hard';
  note?: string;
  at: string;
}

interface State {
  xp: number;
  xpByDay: Record<string, number>;
  studyDays: string[];
  runs: Record<string, Run>;
  completed: Record<string, string>;
  concepts: Record<string, ConceptState>;
  flags: Flag[];
  /** The learner's last correct code per exercise, shown in the session recap. */
  savedCode: Record<Ref, string>;
  importedCourses: Course[];
  disabledModules: Record<string, string[]>;
  dailyGoal: number | null;
  activeCourseId: string | null;
  generator: GeneratorConfig;
  /** A generation job in progress, so leaving the screen never loses it. */
  pendingJob: { id: string; title: string; courseId: string } | null;
  /** Sessions generated into a built-in course (built-in course files stay untouched). */
  courseExtensions: Record<string, { sessions: Session[]; concepts: Concept[]; modules: string[] }>;
  /**
   * Deliberate resets, so syncing never brings reset progress back: lesson id, "c:<concept id>",
   * or "*" for everything, mapped to when it was reset (ISO).
   */
  resets: Record<string, string>;

  startRun: (id: string, kind: Run['kind'], queue: Ref[], fresh?: boolean) => Run;
  recordAnswer: (runId: string, r: Ref, conceptId: string, correct: boolean, code?: string) => { attempts: number; requeued: boolean };
  advance: (runId: string) => void;
  discardRun: (runId: string) => void;
  flag: (f: Omit<Flag, 'at'>) => void;
  importCourse: (c: Course) => void;
  addSession: (courseId: string, session: Session, concepts: Concept[], modules: string[]) => void;
  setGenerator: (g: GeneratorConfig) => void;
  setPendingJob: (j: { id: string; title: string; courseId: string } | null) => void;
  removeCourse: (id: string) => void;
  toggleModule: (courseId: string, moduleId: string) => void;
  setDailyGoal: (n: number | null) => void;
  setActiveCourse: (id: string) => void;
  resetProgress: () => void;
}

// Ids of the built-in content: its own sessions are fixed, new ones are extensions.
const builtInCourseIds = new Set([sample.id]);
const builtInSessionIds = new Set(sample.sessions.map((x) => x.id));

/** Progress with every trace of the given lessons and concepts removed. */
function progressWithout(s: State, lessonIds: Set<string>, conceptIds: Set<string>): Partial<State> {
  const inLessons = (r: Ref) => lessonIds.has(splitRef(r).lessonId);
  return {
    runs: Object.fromEntries(Object.entries(s.runs).filter(([id, run]) => !lessonIds.has(id) && !run.queue.some(inLessons))),
    completed: Object.fromEntries(Object.entries(s.completed).filter(([id]) => !lessonIds.has(id))),
    savedCode: Object.fromEntries(Object.entries(s.savedCode).filter(([r]) => !inLessons(r))),
    flags: s.flags.filter((f) => !inLessons(f.ref)),
    concepts: Object.fromEntries(Object.entries(s.concepts).filter(([id]) => !conceptIds.has(id))),
  };
}

const idbStorage = {
  getItem: async (name: string) => (await idbGet<string>(name)) ?? null,
  setItem: (name: string, value: string) => idbSet(name, value),
  removeItem: (name: string) => idbDel(name),
};

const empty = {
  xp: 0,
  xpByDay: {} as Record<string, number>,
  studyDays: [] as string[],
  runs: {} as Record<string, Run>,
  completed: {} as Record<string, string>,
  concepts: {} as Record<string, ConceptState>,
  flags: [] as Flag[],
  savedCode: {} as Record<Ref, string>,
};

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...empty,
      importedCourses: [],
      disabledModules: {},
      dailyGoal: null,
      activeCourseId: null,
      generator: { url: '', token: '' },
      pendingJob: null,
      courseExtensions: {},
      resets: {},

      startRun(id, kind, queue, fresh) {
        const existing = get().runs[id];
        if (existing && !existing.finishedAt && !fresh) return existing;
        const run: Run = { id, kind, queue, index: 0, attempts: {}, requeued: [], firstTry: {}, xp: 0, startedAt: new Date().toISOString() };
        set((s) => ({ runs: { ...s.runs, [id]: run } }));
        return run;
      },

      recordAnswer(runId, r, conceptId, correct, code) {
        const s = get();
        const run = s.runs[runId];
        if (!run) return { attempts: 0, requeued: false };
        const attempts = (run.attempts[r] ?? 0) + 1;
        const today = dayKey();
        const isFirst = run.firstTry[r] === undefined;
        const earned = correct ? (attempts === 1 ? XP.firstTry : attempts === 2 ? XP.afterRetry : 0) : 0;
        let queue = run.queue;
        let requeued = run.requeued;
        let didRequeue = false;
        if (!correct && attempts >= 2 && !run.requeued.includes(r)) {
          queue = [...queue, r];
          requeued = [...requeued, r];
          didRequeue = true;
        }
        set({
          runs: {
            ...s.runs,
            [runId]: {
              ...run,
              queue,
              requeued,
              attempts: { ...run.attempts, [r]: attempts },
              firstTry: isFirst ? { ...run.firstTry, [r]: correct } : run.firstTry,
              xp: run.xp + earned,
            },
          },
          concepts: isFirst ? { ...s.concepts, [conceptId]: updateConcept(s.concepts[conceptId], correct, splitRef(r).screenId, today) } : s.concepts,
          xp: s.xp + earned,
          xpByDay: { ...s.xpByDay, [today]: (s.xpByDay[today] ?? 0) + earned },
          studyDays: s.studyDays.includes(today) ? s.studyDays : [...s.studyDays, today],
          savedCode: correct && code !== undefined ? { ...s.savedCode, [r]: code } : s.savedCode,
        });
        return { attempts, requeued: didRequeue };
      },

      advance(runId) {
        const s = get();
        const run = s.runs[runId];
        if (!run) return;
        const index = run.index + 1;
        if (index < run.queue.length) {
          // Reset attempts for a requeued item so it gets a fresh try.
          const next = run.queue[index];
          const attempts = run.requeued.includes(next) && run.queue.indexOf(next) < index ? { ...run.attempts, [next]: 0 } : run.attempts;
          set({ runs: { ...s.runs, [runId]: { ...run, index, attempts } } });
          return;
        }
        const today = dayKey();
        const bonus = run.kind === 'lesson' && !s.completed[runId] ? XP.lessonComplete : 0;
        set({
          runs: { ...s.runs, [runId]: { ...run, index, finishedAt: new Date().toISOString(), xp: run.xp + bonus } },
          // A timestamp, so progress from two devices can be merged in order.
          completed: run.kind === 'lesson' ? { ...s.completed, [runId]: s.completed[runId] ?? new Date().toISOString() } : s.completed,
          xp: s.xp + bonus,
          xpByDay: { ...s.xpByDay, [today]: (s.xpByDay[today] ?? 0) + bonus },
          studyDays: s.studyDays.includes(today) ? s.studyDays : [...s.studyDays, today],
        });
      },

      discardRun(runId) {
        const runs = { ...get().runs };
        delete runs[runId];
        set({ runs });
      },

      flag(f) {
        set((s) => ({ flags: [...s.flags.filter((x) => x.ref !== f.ref), { ...f, at: new Date().toISOString() }] }));
      },

      importCourse(c) {
        // Adding never removes: a course that's already there gains the new sessions
        // (a session with the same id is updated in place), and keeps every other one.
        const builtIn = builtInCourseIds.has(c.id);
        const existing = get().importedCourses.find((x) => x.id === c.id);
        if (builtIn || existing) {
          for (const session of c.sessions) get().addSession(c.id, session, c.concepts, c.modules);
          return;
        }
        const addedAt = new Date().toISOString();
        set((s) => ({ importedCourses: [...s.importedCourses, { ...c, imported: true, sessions: c.sessions.map((x) => ({ ...x, addedAt })) }], activeCourseId: c.id }));
      },
      addSession(courseId, session, concepts, modules) {
        // A built-in course's own sessions are fixed; only extensions can be added or updated.
        if (builtInCourseIds.has(courseId) && builtInSessionIds.has(session.id)) return;
        const s = get();
        const imported = s.importedCourses.find((c) => c.id === courseId);
        const ext = s.courseExtensions[courseId];
        // The same session again (e.g. the same lesson file re-imported) replaces the old
        // one and starts its progress over. Every other session is kept as it is.
        const old = (imported?.sessions ?? ext?.sessions ?? []).find((x) => x.id === session.id);
        let reset: Partial<State> = {};
        let dropped = new Set<string>();
        if (old) {
          const lessonIds = new Set(old.lessons.map((l) => l.id));
          dropped = new Set((imported?.concepts ?? ext?.concepts ?? []).filter((k) => lessonIds.has(k.firstTaughtIn)).map((k) => k.id));
          const at = new Date().toISOString();
          reset = {
            ...progressWithout(s, lessonIds, dropped),
            resets: { ...s.resets, ...Object.fromEntries([...lessonIds].map((id) => [id, at])), ...Object.fromEntries([...dropped].map((id) => [`c:${id}`, at])) },
          };
        }
        const mergeConcepts = (list: Concept[]) => {
          const kept = list.filter((k) => !dropped.has(k.id));
          const known = new Set(kept.map((k) => k.id));
          return [...kept, ...concepts.filter((k) => !known.has(k.id))];
        };
        const added = { ...session, addedAt: new Date().toISOString() };
        const mergeSessions = (list: Session[]) => (old ? list.map((x) => (x.id === session.id ? added : x)) : [...list, added]);
        if (!imported) {
          set({
            ...reset,
            courseExtensions: {
              ...s.courseExtensions,
              [courseId]: {
                sessions: mergeSessions(ext?.sessions ?? []),
                concepts: mergeConcepts(ext?.concepts ?? []),
                modules: [...new Set([...(ext?.modules ?? []), ...modules])],
              },
            },
            activeCourseId: courseId,
          });
          return;
        }
        set({
          ...reset,
          importedCourses: s.importedCourses.map((c) =>
            c.id !== courseId
              ? c
              : { ...c, modules: [...new Set([...c.modules, ...modules])], concepts: mergeConcepts(c.concepts), sessions: mergeSessions(c.sessions) },
          ),
          activeCourseId: courseId,
        });
      },
      setGenerator: (g) => set({ generator: g }),
      setPendingJob: (j) => set({ pendingJob: j }),
      removeCourse(id) {
        set((s) => ({ importedCourses: s.importedCourses.filter((x) => x.id !== id), activeCourseId: s.activeCourseId === id ? null : s.activeCourseId }));
      },
      toggleModule(courseId, moduleId) {
        set((s) => {
          const off = s.disabledModules[courseId] ?? [];
          return { disabledModules: { ...s.disabledModules, [courseId]: off.includes(moduleId) ? off.filter((m) => m !== moduleId) : [...off, moduleId] } };
        });
      },
      setDailyGoal: (n) => set({ dailyGoal: n }),
      setActiveCourse: (id) => set({ activeCourseId: id }),
      resetProgress: () => set((s) => ({ ...empty, resets: { ...s.resets, '*': new Date().toISOString() } })),
    }),
    {
      name: 'primer-progress',
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => {
        const { startRun, recordAnswer, advance, discardRun, flag, importCourse, addSession, setGenerator, setPendingJob, removeCourse, toggleModule, setDailyGoal, setActiveCourse, resetProgress, ...data } = s;
        return data;
      },
    },
  ),
);

/* ---------- Backups ----------
   A file you keep, move between devices, or restore after clearing the browser.
   The generator's address and token stay out of it. */

const BACKUP_FORMAT = 'primer-backup';
const BACKUP_VERSION = 1;
export const PROGRESS_KEYS = ['xp', 'xpByDay', 'studyDays', 'runs', 'completed', 'concepts', 'flags', 'savedCode', 'importedCourses', 'courseExtensions', 'disabledModules', 'dailyGoal', 'activeCourseId', 'resets'] as const;

export interface BackupSummary {
  savedAt: string;
  xp: number;
  lessons: number;
  courses: number;
}

export function exportBackup(): string {
  const s = useStore.getState();
  const data = Object.fromEntries(PROGRESS_KEYS.map((k) => [k, s[k]]));
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, savedAt: new Date().toISOString(), data });
}

export function readBackup(text: string): { data: Record<string, unknown>; summary: BackupSummary } {
  let parsed: { format?: string; version?: number; savedAt?: string; data?: Record<string, unknown> };
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("This isn't a Primer backup file.");
  }
  if (parsed?.format !== BACKUP_FORMAT || !parsed.data || typeof parsed.data !== 'object') throw new Error("This isn't a Primer backup file.");
  if ((parsed.version ?? 0) > BACKUP_VERSION) throw new Error('This backup is from a newer version of Primer. Update the app first.');
  const d = parsed.data;
  if (typeof d.xp !== 'number' || typeof d.completed !== 'object' || typeof d.concepts !== 'object') throw new Error('This backup is damaged.');
  return {
    data: Object.fromEntries(PROGRESS_KEYS.filter((k) => k in d).map((k) => [k, d[k]])),
    summary: {
      savedAt: parsed.savedAt ?? '',
      xp: d.xp as number,
      lessons: Object.keys(d.completed as object).length,
      courses: Array.isArray(d.importedCourses) ? d.importedCourses.length : 0,
    },
  };
}

export function restoreBackup(data: Record<string, unknown>) {
  // Restoring replaces progress everywhere: older synced copies give way to this one.
  useStore.setState({ ...empty, importedCourses: [], courseExtensions: {}, ...data, resets: { ...((data.resets as Record<string, string>) ?? {}), '*': new Date().toISOString() } });
}

/** Asks the browser not to clear this app's storage when space runs low. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

export const useHydrated = () => {
  return useStore.persist.hasHydrated();
};
