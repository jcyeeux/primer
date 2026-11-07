import { describe, expect, it } from 'vitest';
import { mergeSnapshots, type Snapshot } from './merge';
import type { Run } from './store';

const base = (over: Partial<Snapshot> = {}): Snapshot => ({
  savedAt: '2026-11-07T10:00:00Z',
  resets: {},
  xp: 0,
  xpByDay: {},
  studyDays: [],
  runs: {},
  completed: {},
  concepts: {},
  flags: [],
  savedCode: {},
  importedCourses: [],
  courseExtensions: {},
  disabledModules: {},
  dailyGoal: null,
  activeCourseId: null,
  ...over,
});
const run = (id: string, over: Partial<Run> = {}): Run => ({ id, kind: 'lesson', queue: [`${id}::a`], index: 0, attempts: {}, requeued: [], firstTry: {}, xp: 0, startedAt: '2026-11-07T09:00:00Z', ...over });

describe('merging two devices', () => {
  it('keeps progress made on both devices', () => {
    const phone = base({ xpByDay: { '2026-11-06': 30 }, completed: { l1: '2026-11-06T08:00:00Z' }, studyDays: ['2026-11-06'] });
    const laptop = base({ xpByDay: { '2026-11-07': 20 }, completed: { l2: '2026-11-07T08:00:00Z' }, studyDays: ['2026-11-07'] });
    const m = mergeSnapshots(phone, laptop);
    expect(m.xp).toBe(50);
    expect(Object.keys(m.completed).sort()).toEqual(['l1', 'l2']);
    expect(m.studyDays).toEqual(['2026-11-06', '2026-11-07']);
  });

  it("doesn't double-count the same day", () => {
    const a = base({ xpByDay: { '2026-11-07': 40 } });
    const b = base({ xpByDay: { '2026-11-07': 25 } });
    expect(mergeSnapshots(a, b).xp).toBe(40);
  });

  it('keeps the furthest-along copy of a lesson and the newest state of an idea', () => {
    const a = base({ runs: { l1: run('l1', { index: 3 }) }, concepts: { c1: { mastery: 20, step: 0, nextReview: 'x', attempts: 1, misses: 0, updatedAt: '2026-11-07T09:00:00Z' } } });
    const b = base({ runs: { l1: run('l1', { index: 5, finishedAt: '2026-11-07T09:30:00Z' }) }, concepts: { c1: { mastery: 40, step: 1, nextReview: 'y', attempts: 2, misses: 0, updatedAt: '2026-11-07T09:40:00Z' } } });
    const m = mergeSnapshots(a, b);
    expect(m.runs.l1.finishedAt).toBeDefined();
    expect(m.concepts.c1.mastery).toBe(40);
  });

  it('keeps sessions added on either device', () => {
    const s = (id: string) => ({ id, title: id, summary: '', sourceFiles: [], version: 1, lessons: [], addedAt: '2026-11-07T00:00:00Z' });
    const a = base({ courseExtensions: { course: { sessions: [s('g1')], concepts: [], modules: ['core'] } } });
    const b = base({ courseExtensions: { course: { sessions: [s('g2')], concepts: [], modules: ['python'] } } });
    const m = mergeSnapshots(a, b);
    expect(m.courseExtensions.course.sessions.map((x) => x.id)).toEqual(['g1', 'g2']);
  });

  it('respects a full reset: older copies stop counting', () => {
    const resetPhone = base({ savedAt: '2026-11-07T12:00:00Z', resets: { '*': '2026-11-07T11:00:00Z' } });
    const oldCloud = base({ savedAt: '2026-11-07T10:00:00Z', xpByDay: { '2026-11-06': 90 }, completed: { l1: '2026-11-06T08:00:00Z' } });
    const m = mergeSnapshots(resetPhone, oldCloud);
    expect(m.xp).toBe(0);
    expect(m.completed).toEqual({});
  });

  it('respects a replaced session: its old progress stays reset, the rest stays', () => {
    const replaced = base({ resets: { l1: '2026-11-07T11:00:00Z', 'c:c1': '2026-11-07T11:00:00Z' }, completed: { l2: '2026-11-07T08:00:00Z' } });
    const cloud = base({
      completed: { l1: '2026-11-07T08:00:00Z', l2: '2026-11-07T08:00:00Z' },
      runs: { l1: run('l1', { finishedAt: '2026-11-07T08:00:00Z' }) },
      savedCode: { 'l1::a': 'print(1)' },
      concepts: { c1: { mastery: 60, step: 2, nextReview: 'x', attempts: 3, misses: 0, updatedAt: '2026-11-07T08:00:00Z' } },
    });
    const m = mergeSnapshots(replaced, cloud);
    expect(Object.keys(m.completed)).toEqual(['l2']);
    expect(m.runs).toEqual({});
    expect(m.savedCode).toEqual({});
    expect(m.concepts).toEqual({});
  });

  it('keeps progress made after a reset', () => {
    const local = base({ resets: { l1: '2026-11-07T11:00:00Z' }, completed: { l1: '2026-11-07T11:30:00Z' } });
    expect(mergeSnapshots(local, base()).completed.l1).toBe('2026-11-07T11:30:00Z');
  });
});
