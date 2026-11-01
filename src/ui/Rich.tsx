import { Fragment, type ReactNode } from 'react';

/** Renders the tiny markup used in lesson text: paragraphs, **bold** and `code`. */
export function Rich({ text, className }: { text: string; className?: string }) {
  const paragraphs = text.split(/\n\s*\n/);
  return (
    <div className={className ?? 'rich'}>
      {paragraphs.map((p, i) => (
        <p key={i}>{inline(p)}</p>
      ))}
    </div>
  );
}

export function inline(text: string): ReactNode {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1)
      return <code key={i} className="inline-code">{part.slice(1, -1)}</code>;
    if (part.startsWith('**') && part.endsWith('**') && part.length > 3)
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    return <Fragment key={i}>{lineBreaks(part)}</Fragment>;
  });
}

function lineBreaks(text: string) {
  const lines = text.split('\n');
  return lines.map((l, i) => (
    <Fragment key={i}>
      {l}
      {i < lines.length - 1 && <br />}
    </Fragment>
  ));
}
