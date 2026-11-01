#!/usr/bin/env node
/** Copies the Python runtime into public/ so the app serves it itself (no CDN, works offline once cached). */
import { copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const from = join(root, 'node_modules/pyodide');
const to = join(root, 'public/pyodide');
mkdirSync(to, { recursive: true });
for (const f of ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json']) {
  copyFileSync(join(from, f), join(to, f));
}
console.log('Python runtime copied to public/pyodide');
