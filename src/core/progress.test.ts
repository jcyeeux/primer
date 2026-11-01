import { describe, expect, it } from 'vitest';
import { computeStreak, updateConcept } from './progress';

describe('streak', () => {
  it('counts consecutive days', () => {
    expect(computeStreak(['2026-11-02', '2026-11-03', '2026-11-04'], '2026-11-04').streak).toBe(3);
  });
  it("doesn't break before today is over", () => {
    expect(computeStreak(['2026-11-02', '2026-11-03'], '2026-11-04').streak).toBe(2);
  });
  it('forgives up to two rest days a week', () => {
    // Mon, Thu studied; Tue+Wed rested in the same week.
    expect(computeStreak(['2026-11-02', '2026-11-05'], '2026-11-05').streak).toBe(2);
  });
  it('breaks on the third missed day in a week', () => {
    expect(computeStreak(['2026-11-02', '2026-11-06'], '2026-11-06').streak).toBe(1);
  });
  it('is zero with no study', () => {
    expect(computeStreak([], '2026-11-06').streak).toBe(0);
  });
});

describe('review ladder', () => {
  it('pushes reviews out on first-try success and pulls in on a miss', () => {
    const a = updateConcept(undefined, true, 'e1', '2026-11-01');
    expect(a.nextReview).toBe('2026-11-02');
    const b = updateConcept(a, true, 'e2', '2026-11-02');
    expect(b.nextReview).toBe('2026-11-05');
    const c = updateConcept(b, false, 'e3', '2026-11-05');
    expect(c.nextReview).toBe('2026-11-06');
    expect(c.step).toBe(-1);
  });
});
