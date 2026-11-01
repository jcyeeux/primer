import { useStore, type Run } from '../core/store';
import { allLessons, lessonQueue, locate, locateLesson, useCourses } from '../core/content';
import { go } from '../ui/router';
import { CheckIcon } from '../ui/Icons';

export function LessonDone({ run }: { run: Run }) {
  const courses = useCourses();
  const startRun = useStore((s) => s.startRun);
  const completed = useStore((s) => s.completed);
  const disabled = useStore((s) => s.disabledModules);

  const items = Object.keys(run.firstTry);
  const firstTry = items.filter((r) => run.firstTry[r]).length;
  const struggled = [...new Set(items.filter((r) => !run.firstTry[r]).map((r) => locate(courses, r)?.screen?.conceptId).filter(Boolean))] as string[];
  const located = run.kind === 'lesson' ? locateLesson(courses, run.id) : null;
  const conceptName = (id: string) => courses.flatMap((c) => c.concepts).find((c) => c.id === id)?.name ?? id;

  let next: { id: string; title: string } | null = null;
  let sessionDone = false;
  if (located) {
    const list = allLessons(located.course);
    const idx = list.findIndex((l) => l.lesson.id === run.id);
    const upcoming = list.slice(idx + 1).find((l) => !completed[l.lesson.id]) ?? null;
    next = upcoming ? { id: upcoming.lesson.id, title: upcoming.lesson.title } : null;
    sessionDone = located.session.lessons.every((l) => completed[l.id]);
  }

  function startNext() {
    if (!next || !located) return;
    const lesson = locateLesson(courses, next.id)!.lesson;
    startRun(lesson.id, 'lesson', lessonQueue(lesson, disabled[located.course.id] ?? []));
    go(`play/${lesson.id}`);
  }

  return (
    <div className="page done">
      <div className="done-mark" aria-hidden>
        <CheckIcon width={34} height={34} strokeWidth={2.4} />
      </div>
      <h1>{run.kind === 'lesson' ? 'Lesson complete' : run.kind === 'review' ? 'Review done' : 'Warmed up'}</h1>
      {located && <p className="muted">{located.lesson.title}</p>}

      <div className="stat-row">
        <div className="stat">
          <span className="stat-value">+{run.xp}</span>
          <span className="stat-label">XP</span>
        </div>
        <div className="stat">
          <span className="stat-value">{items.length ? Math.round((firstTry / items.length) * 100) : 100}%</span>
          <span className="stat-label">First try</span>
        </div>
        <div className="stat">
          <span className="stat-value">{items.length}</span>
          <span className="stat-label">Exercises</span>
        </div>
      </div>

      {struggled.length > 0 && (
        <div className="card soft">
          <h2 className="card-title">Coming back in your review</h2>
          <p className="muted small">These tripped you up, so they'll show up again tomorrow.</p>
          <ul className="chips">
            {struggled.map((c) => (
              <li key={c} className="chip">{conceptName(c)}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="stack">
        {sessionDone && located && (
          <button className="btn secondary block pressable" onClick={() => go(`recap/${located.course.id}/${located.session.id}`)}>See the session recap</button>
        )}
        {next ? (
          <button className="btn primary block pressable" onClick={startNext}>Next: {next.title}</button>
        ) : null}
        <button className="btn ghost block pressable" onClick={() => go(run.kind === 'lesson' ? 'path' : 'home')}>
          {run.kind === 'lesson' ? 'Back to path' : 'Back home'}
        </button>
      </div>
    </div>
  );
}
