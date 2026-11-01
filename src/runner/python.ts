import type { CodeTests } from '../core/types';
import type { PyError } from './explain';

export type RunnerStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

export interface RunResult {
  stdout: string;
  truncated: boolean;
  error: PyError | null;
  /** stdoutOk is null when the exercise has no expected output. */
  tests?: { failures: string[]; expectedStdout?: string | null; stdoutOk?: boolean | null; assertFailures?: string[]; requirements?: { message: string; ok: boolean }[] };
}

const TIMEOUT_MS = 5000;
const MAX_LINES = 400;

type Pending = { resolve: (r: RunResult) => void; timer?: number };

class PythonRunner {
  status: RunnerStatus = 'idle';
  private worker: Worker | null = null;
  private listeners = new Set<() => void>();
  private pending = new Map<number, Pending>();
  private waitingForReady: (() => void)[] = [];
  private nextId = 1;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getStatus = () => this.status;

  private set(status: RunnerStatus) {
    this.status = status;
    this.listeners.forEach((fn) => fn());
  }

  /** Starts loading Python in the background. Safe to call often. */
  preload() {
    if (this.worker || typeof Worker === 'undefined') return;
    this.set('loading');
    const worker = new Worker(new URL(`${import.meta.env.BASE_URL}py-worker.js`, location.href));
    this.worker = worker;
    worker.onmessage = (e) => {
      const msg = e.data;
      if (msg.type === 'ready') {
        this.set('ready');
        this.waitingForReady.splice(0).forEach((fn) => fn());
      } else if (msg.type === 'load-error') {
        this.set('unavailable');
        this.waitingForReady.splice(0).forEach((fn) => fn());
      } else if (msg.type === 'result') {
        const p = this.pending.get(msg.id);
        if (!p) return;
        clearTimeout(p.timer);
        this.pending.delete(msg.id);
        p.resolve(this.trim(msg.result));
      }
    };
    worker.onerror = () => {
      this.set('unavailable');
      this.waitingForReady.splice(0).forEach((fn) => fn());
    };
    worker.postMessage({ type: 'boot' });
  }

  private trim(result: RunResult): RunResult {
    const lines = result.stdout.split('\n');
    if (lines.length <= MAX_LINES) return { ...result, truncated: false };
    return { ...result, stdout: lines.slice(0, MAX_LINES).join('\n'), truncated: true };
  }

  private whenReady(): Promise<void> {
    if (this.status === 'ready' || this.status === 'unavailable') return Promise.resolve();
    this.preload();
    return new Promise((resolve) => this.waitingForReady.push(resolve));
  }

  get available() {
    return this.status !== 'unavailable';
  }

  async run(code: string, tests?: CodeTests): Promise<RunResult | null> {
    await this.whenReady();
    if (this.status !== 'ready' || !this.worker) return null;
    const id = this.nextId++;
    return new Promise<RunResult>((resolve) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        this.restart();
        resolve({ stdout: '', truncated: false, error: { type: 'Timeout', message: 'Stopped after 5 seconds', line: null }, tests: tests ? { failures: ['Your code took too long to finish.'] } : undefined });
      }, TIMEOUT_MS);
      this.pending.set(id, { resolve, timer });
      this.worker!.postMessage({ type: 'run', id, code, tests });
    });
  }

  /** Kills a running script. Python reloads from cache in the background. */
  stop() {
    if (this.pending.size === 0) return;
    this.pending.forEach((p) => {
      clearTimeout(p.timer);
      p.resolve({ stdout: '', truncated: false, error: { type: 'Stopped', message: 'You stopped the run.', line: null } });
    });
    this.pending.clear();
    this.restart();
  }

  private restart() {
    this.worker?.terminate();
    this.worker = null;
    this.status = 'idle';
    this.preload();
  }
}

export const python = new PythonRunner();
