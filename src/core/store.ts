import { create } from 'zustand';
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
  pendingJob: { id: string; title: string } | null;

  startRun: (id: string, kind: Run['kind'], queue: Ref[], fresh?: boolean) => Run;
  recordAnswer: (runId: string, r: Ref, conceptId: string, correct: boolean, code?: string) => { attempts: number; requeued: boolean };
  advance: (runId: string) => void;
  discardRun: (runId: string) => void;
  flag: (f: Omit<Flag, 'at'>) => void;
  importCourse: (c: Course) => void;
  addSession: (courseId: string, session: Session, concepts: Concept[], modules: string[]) => void;
  setGenerator: (g: GeneratorConfig) => void;
  setPendingJob: (j: { id: string; title: string } | null) => void;
  removeCourse: (id: string) => void;
  toggleModule: (courseId: string, moduleId: string) => void;
  setDailyGoal: (n: number | null) => void;
  setActiveCourse: (id: string) => void;
  resetProgress: () => void;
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
          completed: run.kind === 'lesson' ? { ...s.completed, [runId]: s.completed[runId] ?? today } : s.completed,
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
        set((s) => ({ importedCourses: [...s.importedCourses.filter((x) => x.id !== c.id), { ...c, imported: true }], activeCourseId: c.id }));
      },
      addSession(courseId, session, concepts, modules) {
        set((s) => ({
          importedCourses: s.importedCourses.map((c) => {
            if (c.id !== courseId) return c;
            const known = new Set(c.concepts.map((k) => k.id));
            return {
              ...c,
              modules: [...new Set([...c.modules, ...modules])],
              // Concepts are scoped to a course: one taught again keeps its first lesson and its mastery.
              concepts: [...c.concepts, ...concepts.filter((k) => !known.has(k.id))],
              sessions: [...c.sessions.filter((x) => x.id !== session.id), session],
            };
          }),
          activeCourseId: courseId,
        }));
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
      resetProgress: () => set({ ...empty }),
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

export const useHydrated = () => {
  return useStore.persist.hasHydrated();
};
