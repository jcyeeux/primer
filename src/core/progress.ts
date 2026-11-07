import { addDays, dayKey, weekKey } from './dates';

/** Interval ladder in days. Start simple; FSRS can come later. */
export const LADDER = [1, 3, 7, 14, 30];
export const REST_DAYS_PER_WEEK = 2;
export const DAILY_REVIEW_CAP = 20;

export interface ConceptState {
  mastery: number;
  step: number;
  nextReview: string;
  lastExerciseId?: string;
  attempts: number;
  misses: number;
  /** When this concept last changed (ISO), so two devices' copies can be merged. */
  updatedAt?: string;
}

/** First-try result for a concept moves it along (or back down) the ladder. */
export function updateConcept(prev: ConceptState | undefined, correctFirstTry: boolean, exerciseId: string, today = dayKey()): ConceptState {
  const base: ConceptState = prev ?? { mastery: 0, step: -1, nextReview: today, attempts: 0, misses: 0 };
  if (correctFirstTry) {
    const step = Math.min(base.step + 1, LADDER.length - 1);
    return {
      ...base,
      step,
      mastery: Math.min(100, base.mastery + 20),
      nextReview: addDays(today, LADDER[step]),
      lastExerciseId: exerciseId,
      attempts: base.attempts + 1,
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    ...base,
    step: -1,
    mastery: Math.max(0, base.mastery - 15),
    nextReview: addDays(today, 1),
    lastExerciseId: exerciseId,
    attempts: base.attempts + 1,
    misses: base.misses + 1,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Streak with two free rest days per week. Today doesn't break the streak until
 * it's over; a missed day uses a rest day if the week has one left.
 */
export function computeStreak(studyDays: string[], today = dayKey()): { streak: number; restUsedThisWeek: number } {
  const studied = new Set(studyDays);
  const restUsed = new Map<string, number>();
  let streak = 0;
  let cursor = studied.has(today) ? today : addDays(today, -1);
  const earliest = studyDays.reduce((a, b) => (a < b ? a : b), today);
  while (cursor >= earliest) {
    if (studied.has(cursor)) {
      streak++;
    } else {
      const wk = weekKey(cursor);
      const used = restUsed.get(wk) ?? 0;
      if (used >= REST_DAYS_PER_WEEK) break;
      restUsed.set(wk, used + 1);
    }
    cursor = addDays(cursor, -1);
  }
  if (streak === 0) return { streak: 0, restUsedThisWeek: 0 };
  return { streak, restUsedThisWeek: restUsed.get(weekKey(today)) ?? 0 };
}

export const XP = { firstTry: 10, afterRetry: 5, lessonComplete: 20 };
