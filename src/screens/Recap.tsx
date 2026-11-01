import { useStore } from '../core/store';
import { useCourses } from '../core/content';
import { CodeBlock } from '../ui/Code';
import { ref } from '../core/store';
import { href } from '../ui/router';

export function Recap({ courseId, sessionId }: { courseId: string; sessionId: string }) {
  const courses = useCourses();
  const concepts = useStore((s) => s.concepts);
  const savedCode = useStore((s) => s.savedCode);
  const course = courses.find((c) => c.id === courseId);
  const session = course?.sessions.find((s) => s.id === sessionId);
  if (!course || !session) return <div className="page"><p>Session not found.</p></div>;

  const ids = [...new Set(session.lessons.flatMap((l) => l.conceptIds))];
  const learned = course.concepts.filter((c) => ids.includes(c.id));
  const struggled = learned.filter((c) => (concepts[c.id]?.misses ?? 0) > 0);
  const project = session.lessons.find((l) => l.kind === 'project');
  const projectCode = project
    ? [...project.screens].reverse().map((s) => savedCode[ref(project.id, s.id)]).find(Boolean)
    : undefined;

  return (
    <div className="page">
      <header className="page-head">
        <span className="eyebrow">Session recap</span>
        <h1>{session.title}</h1>
      </header>

      <section className="card">
        <h2 className="card-title">What you learned</h2>
        <dl className="glossary compact">
          {learned.map((c) => (
            <div key={c.id} className="term">
              <dt>{c.name}</dt>
              <dd>{c.definition}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card soft">
        <h2 className="card-title">What you struggled with</h2>
        {struggled.length ? (
          <>
            <ul className="chips">
              {struggled.map((c) => (
                <li key={c.id} className="chip">{c.name}</li>
              ))}
            </ul>
            <p className="muted small">These are in your review queue, so they'll keep coming back until they stick.</p>
          </>
        ) : (
          <p className="muted">Nothing. You got every idea on the first or second try.</p>
        )}
      </section>

      {project && (
        <section className="card">
          <h2 className="card-title">Your mini project</h2>
          <p className="muted small">{project.title.replace(/^Mini project:\s*/i, '')}</p>
          {projectCode ? (
            <CodeBlock code={'# Your final, working code\n' + projectCode} />
          ) : (
            <p className="muted">Finish the mini project to see your code here.</p>
          )}
        </section>
      )}
      <a className="btn ghost block pressable" href={href('path')}>Back to path</a>
    </div>
  );
}
