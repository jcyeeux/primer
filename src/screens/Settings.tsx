import { useStore } from '../core/store';
import { locate, useCourses } from '../core/content';
import { getModule } from '../core/registry';
import { HoldButton } from '../ui/HoldButton';
import { GeneratorSettings } from './GeneratorSettings';
import { Backup } from './Backup';
import { Materials } from './Materials';
import { Account } from './Account';

const GOALS: (number | null)[] = [null, 20, 50, 100];

export function Settings() {
  const courses = useCourses();
  const s = useStore();
  const reasonLabel = { wrong: 'Answer key wrong', unclear: 'Unclear', 'too-hard': 'Too hard' } as const;

  return (
    <div className="page">
      <header className="page-head">
        <h1>Settings</h1>
      </header>

      <section className="card">
        <h2 className="card-title">Daily goal</h2>
        <div className="segmented" role="radiogroup" aria-label="Daily XP goal">
          {GOALS.map((g) => (
            <button key={String(g)} role="radio" aria-checked={s.dailyGoal === g} className="seg pressable" data-on={s.dailyGoal === g} onClick={() => s.setDailyGoal(g)}>
              {g ? `${g} XP` : 'None'}
            </button>
          ))}
        </div>
      </section>

      <Account />

      <Materials />

      <GeneratorSettings />

      <section className="card">
        <h2 className="card-title">Modules</h2>
        <p className="muted small">Turning a module off hides its exercises and keeps your progress.</p>
        {courses.map((c) => (
          <div key={c.id} className="module-group">
            <strong className="small">{c.title}</strong>
            {c.modules.map((m) => {
              const mod = getModule(m);
              const on = !(s.disabledModules[c.id] ?? []).includes(m);
              const locked = m === 'core';
              return (
                <label key={m} className="toggle-row">
                  <span>
                    {mod?.name ?? m}
                    <small className="muted">{locked ? 'Always on' : mod?.description}</small>
                  </span>
                  <input type="checkbox" className="switch" checked={on} disabled={locked} onChange={() => s.toggleModule(c.id, m)} />
                </label>
              );
            })}
            {c.imported && (
              <button className="btn ghost small pressable" onClick={() => s.removeCourse(c.id)}>Remove this course</button>
            )}
          </div>
        ))}
      </section>

      <section className="card">
        <h2 className="card-title">Flagged exercises</h2>
        {s.flags.length === 0 ? (
          <p className="muted small">Nothing flagged.</p>
        ) : (
          <ul className="flag-list">
            {s.flags.map((f) => {
              const where = locate(courses, f.ref);
              return (
                <li key={f.ref}>
                  <strong>{reasonLabel[f.reason]}</strong>
                  <small className="muted">
                    {where ? `${where.lesson.title} · ${where.screen?.type === 'exercise' ? where.screen.prompt.slice(0, 60) : ''}` : f.ref}
                  </small>
                  {f.note && <small>“{f.note}”</small>}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Backup />

      <section className="card">
        <h2 className="card-title">Reset</h2>
        <HoldButton onConfirm={s.resetProgress}>Hold to reset progress</HoldButton>
      </section>
    </div>
  );
}
