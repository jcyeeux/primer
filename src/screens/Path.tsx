import { useStore } from '../core/store';
import { lessonBlurb, lessonQueue, oneSentence, useActiveCourse } from '../core/content';
import { go, href } from '../ui/router';
import { CheckIcon } from '../ui/Icons';

export function Path() {
  const course = useActiveCourse();
  const completed = useStore((s) => s.completed);
  const runs = useStore((s) => s.runs);
  const off = useStore((s) => s.disabledModules[course.id] ?? []);
  const startRun = useStore((s) => s.startRun);

  // The first unfinished lesson is highlighted, but nothing is ever locked.
  const nextId = course.sessions.flatMap((s) => s.lessons).find((l) => !completed[l.id])?.id;

  return (
    <div className="page">
      <header className="page-head">
        <h1>{course.title}</h1>
        {oneSentence(course.description) && <p className="muted">{oneSentence(course.description)}</p>}
      </header>
      {course.sessions.map((session) => {
        const doneCount = session.lessons.filter((l) => completed[l.id]).length;
        return (
          <section key={session.id} className="session">
            <div className="session-head">
              <div>
                <h2>{session.title}</h2>
                {oneSentence(session.summary) && <p className="muted small">{oneSentence(session.summary)}</p>}
              </div>
              <span className="chip">{doneCount}/{session.lessons.length}</span>
            </div>
            <ol className="path">
              {session.lessons.map((lesson, i) => {
                const run = runs[lesson.id];
                const state = completed[lesson.id] ? 'done' : run && !run.finishedAt ? 'active' : lesson.id === nextId ? 'next' : 'todo';
                return (
                  <li key={lesson.id} className="path-step" data-state={state} data-kind={lesson.kind ?? 'lesson'}>
                    <button
                      className="path-node pressable"
                      onClick={() => {
                        startRun(lesson.id, 'lesson', lessonQueue(lesson, off), state === 'done');
                        go(`play/${lesson.id}`);
                      }}
                      aria-label={`${lesson.title}${state === 'done' ? ', completed' : ''}`}
                    >
                      <span className="node-dot">{state === 'done' ? <CheckIcon width={18} height={18} strokeWidth={2.4} /> : lesson.kind === 'project' ? '★' : i + 1}</span>
                      <span className="node-body">
                        <strong>{lesson.title}</strong>
                        {(() => {
                          const note = state === 'active' && run ? `In progress · ${Math.round((run.index / run.queue.length) * 100)}%` : state === 'done' ? 'Done' : lessonBlurb(lesson);
                          return note ? <small>{note}</small> : null;
                        })()}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {doneCount === session.lessons.length && (
              <a className="btn ghost small pressable" href={href(`recap/${course.id}/${session.id}`)}>Session recap</a>
            )}
          </section>
        );
      })}
    </div>
  );
}
