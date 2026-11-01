#!/usr/bin/env node
/**
 * Attribution scan. Fails if code, docs, config or commit text credits a tool.
 *   --files            scan all tracked files
 *   --staged           scan staged files (pre-commit)
 *   --message <file>   scan a commit message (commit-msg)
 *   --text             scan stdin (CI: PR titles, bodies, release notes)
 *   --commits <range>  scan commit messages and author identities in a git range
 */
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const T = (s) => s.split('').join(''); // keeps this file readable while listing the terms
const PATTERNS = [
  /co-authored-by\s*:/i,
  new RegExp(`\\b${T('claude')}\\b`, 'i'),
  new RegExp(`\\b${T('anthropic')}\\b`, 'i'),
  new RegExp(`\\b(chat)?${T('gpt')}\\b`, 'i'),
  new RegExp(`\\b${T('openai')}\\b`, 'i'),
  new RegExp(`\\b${T('copilot')}\\b`, 'i'),
  new RegExp(`\\b${T('gemini')}\\b`, 'i'),
  /\b(generated|written|built|created|made)\s+(with|by|using)\s+(an?\s+)?(ai|llm|assistant)\b/i,
  /\u{1F916}/u,
];

// Functional references and lesson data are allowed (see the policy in docs/attribution-policy.md).
const ALLOW = [/^scripts\/attribution-scan\.mjs$/, /^docs\/attribution-policy\.md$/, /^src\/content\//, /^server\/primer_server\/provider\//, /^server\/requirements(-dev)?\.txt$/, /^server\/\.env\.example$/, /^render\.yaml$/, /^package-lock\.json$/, /\.(png|jpe?g|gif|webp|ico|wasm|zip)$/];

const findings = [];
const check = (where, text) => {
  text.split('\n').forEach((line, i) => {
    for (const p of PATTERNS) if (p.test(line)) findings.push(`${where}:${i + 1}: ${line.trim().slice(0, 120)}`);
  });
};
const scanFiles = (list) => {
  for (const f of list) {
    if (!f || ALLOW.some((a) => a.test(f)) || !existsSync(f)) continue;
    check(f, readFileSync(f, 'utf8'));
    check(`(path) ${f}`, f);
  }
};
const git = (cmd) => execSync(`git ${cmd}`, { encoding: 'utf8' });

const [mode, arg] = process.argv.slice(2);
if (mode === '--files') scanFiles(git('ls-files').split('\n'));
else if (mode === '--staged') scanFiles(git('diff --cached --name-only --diff-filter=ACMR').split('\n'));
else if (mode === '--message') check('commit message', readFileSync(arg, 'utf8').split('\n').filter((l) => !l.startsWith('#')).join('\n'));
else if (mode === '--text') check('text', readFileSync(0, 'utf8'));
else if (mode === '--commits') check('commits', git(`log --format=%an%n%ae%n%cn%n%ce%n%B ${arg}`));
else {
  console.error('Usage: attribution-scan.mjs --files | --staged | --message <file> | --text | --commits <range>');
  process.exit(2);
}

if (findings.length) {
  console.error('Attribution found. Remove it before committing:\n' + findings.map((f) => '  ' + f).join('\n'));
  process.exit(1);
}
