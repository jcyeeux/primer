import { useMemo } from 'react';
import { useStore } from '../core/store';
import { buildReview, useCourses } from '../core/content';
import { dayKey, parseDay } from '../core/dates';
import { DAILY_REVIEW_CAP } from '../core/progress';
import { go } from '../ui/router';

export function Review() {
  const courses = useCourses();
  const s = useStore();
  const due = useMemo(() => buildReview(courses, s.concepts, s.disabledModules, s.completed), [courses, s.concepts, s.disabledModules, s.completed]);
  const today = dayKey();
  const all = courses.flatMap((c) => c.concepts.map((k) => ({ ...k, course: c.title })));
  const tracked = all.filter((c) => s.concepts[c.id]).sort((a, b) => s.concepts[a.id].mastery - s.concepts[b.id].mastery);
  const nextDate = tracked.map((c) => s.concepts[c.id].nextReview).filter((d) => d > today).sort()[0];

  function start() {
    s.startRun('review', 'review', due, true);
    go('play/review');
  }

  return (
    <div className="page">
      <header className="page-head">
        <h1>Review</h1>
        <p className="muted">Each idea comes back just before you'd forget it. You get a fresh exercise each time, not the same one.</p>
      </header>

      <section className="suggest">
        {due.length ? (
          <>
            <h2>{due.length} {due.length === 1 ? 'idea is' : 'ideas are'} due</h2>
            <p className="muted">{due.length === DAILY_REVIEW_CAP ? `Capped at ${DAILY_REVIEW_CAP} a day so it never piles up.` : 'Takes a few minutes.'}</p>
            <button className="btn primary block pressable" onClick={start}>Start review</button>
          </>
        ) : (
          <>
            <h2>Nothing due</h2>
            <p className="muted">
              {nextDate ? `Next review: ${parseDay(nextDate).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}.` : 'Finish a lesson and its ideas will start showing up here.'}
            </p>
          </>
        )}
      </section>

      {tracked.length > 0 && (
        <section>
          <h2 className="section-title">How well you know each idea</h2>
          <ul className="mastery-list">
            {tracked.map((c) => {
              const m = s.concepts[c.id];
              return (
                <li key={c.id} className="mastery-row">
                  <div className="mastery-text">
                    <strong>{c.name}</strong>
                    <small className="muted">{m.nextReview <= today ? 'Due now' : `Next ${parseDay(m.nextReview).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`}{courses.length > 1 ? ` · ${c.course}` : ''}</small>
                  </div>
                  <div className="meter" aria-label={`Mastery ${m.mastery} of 100`}>
                    <div style={{ transform: `scaleX(${Math.max(0.03, m.mastery / 100)})` }} data-level={m.step < 0 ? 'low' : m.mastery >= 60 ? 'high' : 'mid'} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
