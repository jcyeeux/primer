import { useEffect, useState } from 'react';
import { requestPersistentStorage, useStore } from './core/store';
import { startSync } from './core/sync';
import { useRoute, href } from './ui/router';
import { Home } from './screens/Home';
import { Path } from './screens/Path';
import { Player } from './screens/Player';
import { Review } from './screens/Review';
import { Glossary } from './screens/Glossary';
import { Playground } from './screens/Playground';
import { Recap } from './screens/Recap';
import { Import } from './screens/Import';
import { Settings } from './screens/Settings';
import { HomeIcon, PathIcon, ReviewIcon, BookIcon, CodeIcon } from './ui/Icons';
import { python } from './runner/python';

const TABS = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'path', label: 'Path', Icon: PathIcon },
  { id: 'review', label: 'Review', Icon: ReviewIcon },
  { id: 'glossary', label: 'Glossary', Icon: BookIcon },
  { id: 'playground', label: 'Code', Icon: CodeIcon },
];

export function App() {
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  const route = useRoute();
  const [page, a, b] = route;

  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);
  useEffect(() => {
    requestPersistentStorage();
  }, []);
  // Sync with the account once this device's progress has loaded.
  useEffect(() => {
    if (hydrated) startSync();
  }, [hydrated]);

  // Load Python quietly in the background so the first Run is quick (and cached for offline).
  useEffect(() => {
    const idle = (window as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1200));
    idle(() => python.preload());
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, a]);

  if (!hydrated) return <div className="boot" aria-label="Loading" />;

  if (page === 'play' && a) return <Player runId={a} />;

  let content;
  switch (page) {
    case 'path': content = <Path />; break;
    case 'review': content = <Review />; break;
    case 'glossary': content = <Glossary />; break;
    case 'playground': content = <Playground />; break;
    case 'recap': content = <Recap courseId={a} sessionId={b} />; break;
    case 'import': content = <Import />; break;
    case 'settings': content = <Settings />; break;
    default: content = <Home />;
  }

  return (
    <div className="shell">
      <div className="view" key={page}>{content}</div>
      <nav className="tabbar" aria-label="Main">
        {TABS.map(({ id, label, Icon }) => (
          <a key={id} href={href(id)} className="tab" aria-current={page === id || (id === 'home' && !TABS.some((t) => t.id === page)) ? 'page' : undefined}>
            <Icon width={22} height={22} />
            <span>{label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
