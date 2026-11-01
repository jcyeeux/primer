import { useMemo } from 'react';
import { useStore } from '../core/store';
import { allLessons, buildReview, buildWarmup, lessonQueue, locateLesson, useActiveCourse, useCourses } from '../core/content';
import { computeStreak, REST_DAYS_PER_WEEK } from '../core/progress';
import { dayKey } from '../core/dates';
import { go, href } from '../ui/router';
import { ArrowIcon, FlameIcon, SparkIcon, CodeIcon, UploadIcon, GearIcon } from '../ui/Icons';

type Action =
  | { kind: 'review'; count: number }
  | { kind: 'continue'; lessonId: string; title: string; progress: number }
  | { kind: 'next'; lessonId: string; title: string; summary: string; warmup: boolean }
  | { kind: 'warmup' }
  | { kind: 'done' };

export function Home() {
  const courses = useCourses();
  const course = useActiveCourse();
  const s = useStore();
  const today = dayKey();
  const { streak, restUsedThisWeek } = computeStreak(s.studyDays, today);
  const todayXp = s.xpByDay[today] ?? 0;
  const off = s.disabledModules[course.id] ?? [];

  const due = useMemo(() => buildReview(courses, s.concepts, s.disabledModules, s.completed), [courses, s.concepts, s.disabledModules, s.completed]);

  // One suggested action, in order: due reviews → unfinished lesson → next lesson → warm-up.
  const action: Action = useMemo(() => {
    if (due.length) return { kind: 'review', count: due.length };
    const open = Object.values(s.runs).find((r) => r.kind === 'lesson' && !r.finishedAt && locateLesson([course], r.id));
    if (open) return { kind: 'continue', lessonId: open.id, title: locateLesson([course], open.id)!.lesson.title, progress: open.index / open.queue.length };
    const list = allLessons(course);
    const nextIdx = list.findIndex((l) => !s.completed[l.lesson.id]);
    if (nextIdx >= 0) {
      const { lesson, session } = list[nextIdx];
      const startsSession = session.lessons[0].id === lesson.id && nextIdx > 0;
      return { kind: 'next', lessonId: lesson.id, title: lesson.title, summary: lesson.summary, warmup: startsSession && Object.keys(s.concepts).length > 0 };
    }
    return Object.keys(s.concepts).length ? { kind: 'warmup' } : { kind: 'done' };
  }, [due.length, s.runs, s.completed, s.concepts, course]);

  function startLesson(id: string) {
    const lesson = locateLesson([course], id)!.lesson;
    s.startRun(id, 'lesson', lessonQueue(lesson, off));
    go(`play/${id}`);
  }
  function startReview() {
    s.startRun('review', 'review', due, true);
    go('play/review');
  }
  function startWarmup() {
    const items = buildWarmup(course, s.concepts, off, s.completed);
    if (!items.length) return;
    s.startRun('warmup', 'warmup', items, true);
    go('play/warmup');
  }

  const total = allLessons(course).length;
  const done = allLessons(course).filter((l) => s.completed[l.lesson.id]).length;

  return (
    <div className="page">
      <header className="home-head">
        <div>
          <p className="muted small">{greeting()}</p>
          <h1>{course.title}</h1>
        </div>
        <a className="icon-btn subtle pressable" href={href('settings')} aria-label="Settings">
          <GearIcon width={20} height={20} />
        </a>
      </header>

      <div className="stat-row compact">
        <div className="stat" title={`${REST_DAYS_PER_WEEK - restUsedThisWeek} rest days left this week`}>
          <span className="stat-value with-icon" data-active={streak > 0}>
            <FlameIcon width={18} height={18} /> {streak}
          </span>
          <span className="stat-label">Day streak</span>
        </div>
        <div className="stat">
          <span className="stat-value with-icon">
            <SparkIcon width={18} height={18} /> {s.xp}
          </span>
          <span className="stat-label">{s.dailyGoal ? `${Math.min(todayXp, s.dailyGoal)}/${s.dailyGoal} today` : `${todayXp} XP today`}</span>
        </div>
        <div className="stat">
          <span className="stat-value">{done}/{total}</span>
          <span className="stat-label">Lessons</span>
        </div>
      </div>
      <p className="muted small rest-note">
        {REST_DAYS_PER_WEEK - restUsedThisWeek} free rest {REST_DAYS_PER_WEEK - restUsedThisWeek === 1 ? 'day' : 'days'} left this week. Missing a day won't break your streak.
      </p>

      <section className="suggest" aria-label="Suggested next step">
        <span className="eyebrow">Up next</span>
        {action.kind === 'review' && (
          <>
            <h2>Review {action.count} {action.count === 1 ? 'idea' : 'ideas'}</h2>
            <p className="muted">They're due today. A quick round now makes them stick.</p>
            <button className="btn primary block pressable" onClick={startReview}>Start review <ArrowIcon width={18} height={18} /></button>
          </>
        )}
        {action.kind === 'continue' && (
          <>
            <h2>{action.title}</h2>
            <div className="mini-progress"><div style={{ transform: `scaleX(${Math.max(0.04, action.progress)})` }} /></div>
            <p className="muted">Pick up right where you left off.</p>
            <button className="btn primary block pressable" onClick={() => go(`play/${action.lessonId}`)}>Continue lesson <ArrowIcon width={18} height={18} /></button>
          </>
        )}
        {action.kind === 'next' && (
          <>
            <h2>{action.title}</h2>
            <p className="muted">{action.summary}</p>
            <button className="btn primary block pressable" onClick={() => startLesson(action.lessonId)}>Start lesson <ArrowIcon width={18} height={18} /></button>
            {action.warmup && <button className="btn ghost block pressable" onClick={startWarmup}>Warm up first (3 quick items)</button>}
          </>
        )}
        {action.kind === 'warmup' && (
          <>
            <h2>You've finished every lesson</h2>
            <p className="muted">Nothing is due. A 3-item warm-up keeps your weakest ideas fresh.</p>
            <button className="btn primary block pressable" onClick={startWarmup}>Warm up</button>
          </>
        )}
        {action.kind === 'done' && (
          <>
            <h2>All caught up</h2>
            <p className="muted">Add your next session's materials to keep going.</p>
            <button className="btn primary block pressable" onClick={() => go('import')}>Add materials</button>
          </>
        )}
      </section>

      <div className="tiles">
        <a className="tile pressable" href={href('playground')}>
          <CodeIcon />
          <span>Playground</span>
        </a>
        <a className="tile pressable" href={href('import')}>
          <UploadIcon />
          <span>Add materials</span>
        </a>
      </div>

      {courses.length > 1 && (
        <section>
          <h2 className="section-title">Your courses</h2>
          <div className="course-list">
            {courses.map((c) => (
              <button key={c.id} className="course-row pressable" data-active={c.id === course.id} onClick={() => s.setActiveCourse(c.id)}>
                <span>
                  <strong>{c.title}</strong>
                  <small className="muted">{c.subject}</small>
                </span>
                {c.id === course.id && <span className="chip">Current</span>}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning, JC' : h < 18 ? 'Good afternoon, JC' : 'Good evening, JC';
}
