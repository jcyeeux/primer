/* Runs Python off the main thread so a slow script can never freeze the screen. */
const PYODIDE_URL = new URL('./pyodide/', self.location.href).href;
let ready = null;

function boot() {
  ready = (async () => {
    importScripts(PYODIDE_URL + 'pyodide.js');
    const py = await self.loadPyodide({ indexURL: PYODIDE_URL });
    const harness = await (await fetch(new URL('./py-harness.py', self.location.href))).text();
    py.runPython(harness);
    return py;
  })();
  ready.then(
    () => self.postMessage({ type: 'ready' }),
    (e) => self.postMessage({ type: 'load-error', message: String(e && e.message || e) }),
  );
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (msg.type === 'boot') {
    if (!ready) boot();
    return;
  }
  if (msg.type === 'run') {
    try {
      const py = await ready;
      const run = py.globals.get('_primer_run');
      const json = run(msg.code, msg.tests ? JSON.stringify(msg.tests) : '');
      run.destroy();
      self.postMessage({ type: 'result', id: msg.id, result: JSON.parse(json) });
    } catch (e) {
      self.postMessage({ type: 'result', id: msg.id, result: { stdout: '', error: { type: 'RunnerError', message: String(e && e.message || e), line: null } } });
    }
  }
};
