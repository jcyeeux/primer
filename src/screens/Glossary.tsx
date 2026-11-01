import { useState } from 'react';
import { useStore } from '../core/store';
import { locateLesson, useActiveCourse } from '../core/content';
import { href } from '../ui/router';

export function Glossary() {
  const course = useActiveCourse();
  const runs = useStore((s) => s.runs);
  const completed = useStore((s) => s.completed);
  const [q, setQ] = useState('');

  // Every term introduced so far: from lessons you've started or finished.
  const started = (id: string) => !!completed[id] || !!runs[id];
  const terms = course.concepts
    .filter((c) => started(c.firstTaughtIn))
    .filter((c) => !q || `${c.name} ${c.definition}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const total = course.concepts.length;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Glossary</h1>
        <p className="muted">Every term you've met so far, in plain words.</p>
      </header>
      <input className="search" type="search" placeholder="Search terms" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search terms" />
      {terms.length === 0 ? (
        <p className="empty">{q ? 'No terms match that.' : 'Terms appear here as soon as a lesson introduces them.'}</p>
      ) : (
        <dl className="glossary">
          {terms.map((c) => {
            const lesson = locateLesson([course], c.firstTaughtIn)?.lesson;
            return (
              <div key={c.id} className="term">
                <dt>{c.name}</dt>
                <dd>{c.definition}</dd>
                {lesson && (
                  <dd className="term-source">
                    Taught in <a href={href('path')}>{lesson.title}</a>
                  </dd>
                )}
              </div>
            );
          })}
        </dl>
      )}
      <p className="muted small">{terms.length} of {total} terms in this course unlocked.</p>
    </div>
  );
}
