import { PythonPlayground } from '../modules/python/Playground';

const KEY = 'primer-playground';
const DEFAULT = 'name = "JC"\nfor i in range(3):\n    print(f"Hello {name}, round {i + 1}")\n';

const readSaved = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

let timer: number | undefined;
const save = (code: string) => {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, code);
    } catch {
      /* storage can be unavailable in private mode */
    }
  }, 300);
};

export function Playground() {
  return (
    <div className="page">
      <header className="page-head">
        <h1>Playground</h1>
      </header>
      <PythonPlayground initialCode={readSaved() ?? DEFAULT} minLines={10} onChange={save} />
    </div>
  );
}
