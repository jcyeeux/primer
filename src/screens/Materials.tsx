import { useCourses } from '../core/content';

const BUILT_IN = 'Built-in sample';

/** Every session and the files it was made from. The files themselves aren't kept. */
export function Materials() {
  const courses = useCourses();
  return (
    <section className="card">
      <h2 className="card-title">Materials</h2>
      <p className="muted small">Primer keeps the file names, not the files.</p>
      {courses.map((course) => (
        <div key={course.id} className="materials-course">
          <strong className="small">{course.title}</strong>
          <ul className="materials-list">
            {course.sessions.map((session) => {
              const builtIn = session.sourceFiles.length === 1 && session.sourceFiles[0] === BUILT_IN;
              return (
                <li key={session.id}>
                  <div className="materials-head">
                    <span>{session.title}</span>
                    <small className="muted">
                      {builtIn ? 'Built in' : session.addedAt ? new Date(session.addedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''}
                    </small>
                  </div>
                  {!builtIn && (
                    <ul className="file-list">
                      {(session.sourceFiles.length ? session.sourceFiles : ['File name not recorded']).map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
