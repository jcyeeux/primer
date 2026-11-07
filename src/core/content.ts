import { useMemo } from 'react';
import sample from '../content/sample-course.json';
import type { Course, ExerciseScreen, Lesson, Screen, Session } from './types';
import { ref, splitRef, useStore, type Ref } from './store';
import { dayKey } from './dates';
import { DAILY_REVIEW_CAP } from './progress';

export const builtInCourses: Course[] = [sample as Course];

export function useCourses(): Course[] {
  const imported = useStore((s) => s.importedCourses);
  const extensions = useStore((s) => s.courseExtensions);
  return useMemo(() => {
    const extended = builtInCourses.map((c) => {
      const ext = extensions[c.id];
      if (!ext) return c;
      const known = new Set(c.concepts.map((k) => k.id));
      return {
        ...c,
        modules: [...new Set([...c.modules, ...ext.modules])],
        concepts: [...c.concepts, ...ext.concepts.filter((k) => !known.has(k.id))],
        sessions: [...c.sessions, ...ext.sessions],
      };
    });
    return [...extended, ...imported];
  }, [imported, extensions]);
}

export function useActiveCourse(): Course {
  const courses = useCourses();
  const id = useStore((s) => s.activeCourseId);
  return courses.find((c) => c.id === id) ?? courses[0];
}

export interface Located {
  course: Course;
  session: Session;
  lesson: Lesson;
  screen?: Screen;
}

export function locateLesson(courses: Course[], lessonId: string): Located | null {
  for (const course of courses)
    for (const session of course.sessions)
      for (const lesson of session.lessons) if (lesson.id === lessonId) return { course, session, lesson };
  return null;
}

export function locate(courses: Course[], r: Ref): Located | null {
  const { lessonId, screenId } = splitRef(r);
  const found = locateLesson(courses, lessonId);
  if (!found) return null;
  const screen = found.lesson.screens.find((s) => s.id === screenId);
  return screen ? { ...found, screen } : null;
}

/** Screens a learner will actually see: exercises from switched-off modules are hidden, not deleted. */
export function visibleScreens(lesson: Lesson, disabled: string[]): Screen[] {
  const kept = lesson.screens.filter((s) => s.type === 'concept' || !disabled.includes(s.module));
  // Never show two concept screens in a row, even after hiding exercises.
  return kept.filter((s, i) => !(s.type === 'concept' && kept[i + 1]?.type === 'concept'));
}

export function lessonQueue(lesson: Lesson, disabled: string[]): Ref[] {
  return visibleScreens(lesson, disabled).map((s) => ref(lesson.id, s.id));
}

/** Descriptions are one simple sentence: the first sentence of whatever was written. */
export function oneSentence(text?: string | null): string | null {
  const first = (text ?? '').trim().split(/(?<=[.!?])\s/)[0];
  if (!first) return null;
  return /[.!?]$/.test(first) ? first : `${first}.`;
}

/** Only project lessons carry a description. */
export function lessonBlurb(lesson: Lesson): string | null {
  return lesson.kind === 'project' ? oneSentence(lesson.summary) : null;
}

export function allLessons(course: Course) {
  return course.sessions.flatMap((session) => session.lessons.map((lesson) => ({ session, lesson })));
}

/**
 * Builds a review set: one exercise per due concept, picking a different exercise
 * from the one seen last so answers can't just be memorized.
 */
export function buildReview(courses: Course[], concepts: Record<string, { nextReview: string; lastExerciseId?: string; mastery: number }>, disabled: Record<string, string[]>, completed: Record<string, string>, opts: { courseId?: string; today?: string } = {}): Ref[] {
  const today = opts.today ?? dayKey();
  const pool = exercisePool(courses, disabled, completed, opts.courseId);
  const due = Object.entries(concepts)
    .filter(([id, c]) => c.nextReview <= today && pool.has(id))
    .sort((a, b) => a[1].mastery - b[1].mastery)
    .slice(0, DAILY_REVIEW_CAP);
  return due.map(([id, c]) => pickExercise(pool.get(id)!, c.lastExerciseId));
}

/** Warm-up: three items from the weakest concepts of the most recent session started. */
export function buildWarmup(course: Course, concepts: Record<string, { mastery: number; lastExerciseId?: string }>, disabled: string[], completed: Record<string, string>): Ref[] {
  const pool = exercisePool([course], { [course.id]: disabled }, completed);
  return [...pool.keys()]
    .filter((id) => concepts[id])
    .sort((a, b) => concepts[a].mastery - concepts[b].mastery)
    .slice(0, 3)
    .map((id) => pickExercise(pool.get(id)!, concepts[id].lastExerciseId));
}

function exercisePool(courses: Course[], disabled: Record<string, string[]>, completed: Record<string, string>, courseId?: string) {
  const pool = new Map<string, Ref[]>();
  for (const course of courses) {
    if (courseId && course.id !== courseId) continue;
    const off = disabled[course.id] ?? [];
    for (const { lesson } of allLessons(course)) {
      if (!completed[lesson.id]) continue;
      for (const s of lesson.screens) {
        if (s.type !== 'exercise' || off.includes(s.module)) continue;
        const list = pool.get(s.conceptId) ?? [];
        list.push(ref(lesson.id, s.id));
        pool.set(s.conceptId, list);
      }
    }
  }
  return pool;
}

function pickExercise(options: Ref[], last?: string): Ref {
  const fresh = options.filter((r) => splitRef(r).screenId !== last);
  const list = fresh.length ? fresh : options;
  return list[Math.floor(Math.random() * list.length)];
}

export type { ExerciseScreen };
