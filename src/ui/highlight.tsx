import type { ReactNode } from 'react';

const KEYWORDS = new Set(
  'False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield'.split(' '),
);
const BUILTINS = new Set('print len range str int float list dict set tuple input type sorted sum min max enumerate zip round abs isinstance open'.split(' '));

const TOKEN = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|f?"(?:\\.|[^"\\\n])*"?|f?'(?:\\.|[^'\\\n])*'?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/g;

/** A small, dependency-free Python highlighter. Good enough for lesson-sized snippets. */
export function highlight(code: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  TOKEN.lastIndex = 0;
  while ((m = TOKEN.exec(code))) {
    if (m.index > last) out.push(code.slice(last, m.index));
    const [text, comment, string, number, word] = m;
    let cls: string | null = null;
    if (comment) cls = 'tk-comment';
    else if (string) cls = 'tk-string';
    else if (number) cls = 'tk-number';
    else if (word && KEYWORDS.has(word)) cls = 'tk-keyword';
    else if (word && BUILTINS.has(word)) cls = 'tk-builtin';
    else if (word && code[TOKEN.lastIndex] === '(') cls = 'tk-call';
    out.push(cls ? <span key={k++} className={cls}>{text}</span> : text);
    last = TOKEN.lastIndex;
  }
  if (last < code.length) out.push(code.slice(last));
  return out;
}
