/** Client for the lesson generation service. The service holds the API key; the app never does. */

export interface GeneratorConfig {
  url: string;
  token: string;
}

export interface UploadResult {
  materialsId: string;
  files: { name: string; chunks: number; skipped: string[]; hasCode: boolean }[];
  errors: string[];
  characters: number;
}

export interface OutlineConcept {
  id: string;
  name: string;
  definition: string;
}
export interface OutlineLesson {
  id: string;
  title: string;
  summary: string;
  kind: 'lesson' | 'project';
  sourceRefs: string[];
  concepts: OutlineConcept[];
}
export interface Outline {
  sessionId: string;
  title: string;
  summary: string;
  language: string;
  modules: string[];
  prerequisites: string[];
  conflicts: string[];
  lessons: OutlineLesson[];
  costUsd: number;
  skipped: Record<string, string[]>;
}

export interface JobState {
  id: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  lessons: Record<string, { title: string; state: 'waiting' | 'drafting' | 'done' | 'dropped' }>;
  log: string[];
  costUsd: number;
  error: string | null;
  session: unknown;
}

export class GeneratorError extends Error {}

/** Keeps only the site part of an address, so a pasted ".../api/health" still works. */
export function normalizeAddress(url: string): string {
  const raw = url.trim();
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).origin;
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

async function call<T>(cfg: GeneratorConfig, path: string, init: RequestInit = {}): Promise<T> {
  const base = normalizeAddress(cfg.url);
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...(init.headers ?? {}), ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}) },
    });
  } catch {
    throw new GeneratorError(
      `Couldn't reach the generator. Check that it's running, and that its PRIMER_ALLOWED_ORIGINS is exactly ${location.origin}`,
    );
  }
  if (res.status === 404 && path === '/api/health') {
    throw new GeneratorError('No generator at this address. Use the URL shown on the service page in Render.');
  }
  if (!res.ok) {
    let detail = `The generator returned an error (${res.status}).`;
    try {
      const body = await res.json();
      if (typeof body?.detail === 'string') detail = body.detail;
    } catch {
      /* keep the generic message */
    }
    throw new GeneratorError(detail);
  }
  try {
    return (await res.json()) as T;
  } catch {
    // A web page came back instead of the generator's data: the address points somewhere else.
    throw new GeneratorError('No generator at this address. Use the URL shown on the service page in Render.');
  }
}

export const generator = {
  health: (cfg: GeneratorConfig) => call<{ ok: boolean; tokenRequired: boolean; modules: string[] }>(cfg, '/api/health'),
  upload(cfg: GeneratorConfig, files: File[]) {
    const form = new FormData();
    files.forEach((f) => form.append('files', f, f.name));
    return call<UploadResult>(cfg, '/api/materials', { method: 'POST', body: form });
  },
  /** `course` is the course this session continues, so the plan builds on what's already taught. */
  outline: (cfg: GeneratorConfig, materialsId: string, sessionId: string, course?: { title: string; concepts: { id: string; name: string; definition: string }[] }) =>
    call<Outline>(cfg, '/api/outline', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        materialsId,
        sessionId,
        courseTitle: course?.title ?? '',
        knownConcepts: (course?.concepts ?? []).map(({ id, name, definition }) => ({ id, name, definition })),
      }),
    }),
  start: (cfg: GeneratorConfig, materialsId: string, outline: Outline, modules: string[]) =>
    call<JobState>(cfg, '/api/jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ materialsId, outline, modules }) }),
  job: (cfg: GeneratorConfig, id: string) => call<JobState>(cfg, `/api/jobs/${encodeURIComponent(id)}`),
  resume: (cfg: GeneratorConfig, id: string) => call<JobState>(cfg, `/api/jobs/${encodeURIComponent(id)}/resume`, { method: 'POST' }),
};

/** Lesson ids must be unique across every course, so each generated session gets its own prefix. */
export const newSessionId = () => 'g' + Date.now().toString(36);
