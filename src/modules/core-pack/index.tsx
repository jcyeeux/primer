import { useMemo, useState } from 'react';
import type { ExerciseModule, ExerciseType, RendererProps } from '../../core/module';
import { OptionList, SequenceBuilder, shuffledIndices, type ChoiceState } from '../../ui/Choices';
import { Rich, inline } from '../../ui/Rich';

/* ---------- Multiple choice / scenario ---------- */

export interface ChoiceData {
  scenario?: string;
  options: { text: string; why: string }[];
  answer: number;
}

export function choiceStates(n: number, picked: number | undefined, _answer: number, graded: boolean, correct: boolean): ChoiceState[] {
  return Array.from({ length: n }, (_, i) => {
    if (!graded) return i === picked ? 'selected' : 'idle';
    if (i === picked) return correct ? 'correct' : 'wrong';
    if (correct) return 'dim';
    return 'idle';
  });
}

function ChoiceRenderer({ screen, response, onChange, locked, result }: RendererProps<ChoiceData, number>) {
  const { options, answer, scenario } = screen.data;
  return (
    <>
      {scenario && <div className="scenario"><Rich text={scenario} /></div>}
      <OptionList
        options={options.map((o) => o.text)}
        states={choiceStates(options.length, response, answer, !!result, !!result?.correct)}
        onPick={(i) => !locked && onChange(i)}
        disabled={locked}
      />
    </>
  );
}

export function validateChoice(d: any): string[] {
  const p: string[] = [];
  if (!Array.isArray(d?.options) || d.options.length < 2) p.push('needs at least two options.');
  else if (d.options.some((o: any) => typeof o?.text !== 'string' || typeof o?.why !== 'string')) p.push('every option needs text and a why.');
  if (typeof d?.answer !== 'number' || d.answer < 0 || d.answer >= (d?.options?.length ?? 0)) p.push('answer must point at an option.');
  return p;
}

const choice: ExerciseType<ChoiceData, number> = {
  label: 'Multiple choice',
  kind: 'recognition',
  Renderer: ChoiceRenderer,
  isReady: (r) => r !== undefined,
  grade: (s, r) => ({ correct: r === s.data.answer, feedback: s.data.options[r]?.why }),
  answer: (s) => s.data.options[s.data.answer].text,
  validate: validateChoice,
};

/* ---------- Match the pairs ---------- */

export interface MatchData {
  pairs: [string, string][];
}
type MatchResponse = Record<number, number>; // left index -> right index (original indices)

function MatchRenderer({ screen, response = {}, onChange, locked, result }: RendererProps<MatchData, MatchResponse>) {
  const { pairs } = screen.data;
  const rightOrder = useMemo(() => shuffledIndices(pairs.length, screen.id), [pairs.length, screen.id]);
  const [activeLeft, setActiveLeft] = useState<number | null>(null);
  const pairOf = (right: number) => Number(Object.keys(response).find((l) => response[+l] === right) ?? -1);
  const slot = (left: number) => Object.keys(response).map(Number).sort((a, b) => a - b).indexOf(left);

  function pickRight(right: number) {
    if (locked) return;
    const existing = pairOf(right);
    if (activeLeft === null) {
      if (existing >= 0) {
        const next = { ...response };
        delete next[existing];
        onChange(next);
      }
      return;
    }
    const next = { ...response };
    if (existing >= 0) delete next[existing];
    next[activeLeft] = right;
    onChange(next);
    setActiveLeft(null);
  }

  const verdictFor = (left: number) => (result ? (response[left] === left ? 'correct' : 'wrong') : undefined);

  return (
    <div className="match">
      <div className="match-col">
        {pairs.map(([l], i) => (
          <button
            key={i}
            type="button"
            className="match-item pressable"
            disabled={locked}
            data-active={activeLeft === i}
            data-paired={response[i] !== undefined}
            data-verdict={verdictFor(i)}
            data-hue={response[i] !== undefined ? slot(i) % 5 : undefined}
            onClick={() => setActiveLeft(activeLeft === i ? null : i)}
          >
            {inline(l)}
          </button>
        ))}
      </div>
      <div className="match-col">
        {rightOrder.map((r) => {
          const left = pairOf(r);
          return (
            <button
              key={r}
              type="button"
              className="match-item pressable"
              disabled={locked}
              data-paired={left >= 0}
              data-verdict={left >= 0 ? verdictFor(left) : undefined}
              data-hue={left >= 0 ? slot(left) % 5 : undefined}
              onClick={() => pickRight(r)}
            >
              {inline(pairs[r][1])}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const match: ExerciseType<MatchData, MatchResponse> = {
  label: 'Match the pairs',
  kind: 'recall',
  Renderer: MatchRenderer,
  isReady: (r, s) => !!r && Object.keys(r).length === s.data.pairs.length,
  grade: (s, r) => {
    const wrong = s.data.pairs.filter((_, i) => r[i] !== i).map(([l]) => l);
    return {
      correct: wrong.length === 0,
      feedback: wrong.length ? `Check the match for: ${wrong.join(', ')}.` : undefined,
    };
  },
  answer: (s) => s.data.pairs.map(([l, r]) => `${l} → ${r}`).join('\n'),
  validate: (d: any) => (Array.isArray(d?.pairs) && d.pairs.length >= 2 && d.pairs.every((p: any) => Array.isArray(p) && p.length === 2) ? [] : ['needs at least two [left, right] pairs.']),
};

/* ---------- Order the steps ---------- */

export interface OrderData {
  steps: string[];
}

export function OrderRenderer({ screen, response, onChange, locked, result, mono }: RendererProps<{ steps?: string[]; lines?: string[] }, number[]> & { mono?: boolean }) {
  const items = screen.data.steps ?? screen.data.lines ?? [];
  const display = useMemo(() => shuffledIndices(items.length, screen.id), [items.length, screen.id]);
  // response holds original indices; the builder works in display positions.
  const order = (response ?? []).map((orig) => display.indexOf(orig));
  return (
    <SequenceBuilder
      items={display.map((i) => items[i])}
      order={order}
      onChange={(o) => onChange(o.map((pos) => display[pos]))}
      locked={locked}
      mono={mono}
      verdict={result ? (result.correct ? 'correct' : 'wrong') : undefined}
    />
  );
}

const order: ExerciseType<OrderData, number[]> = {
  label: 'Order the steps',
  kind: 'recognition',
  Renderer: OrderRenderer as never,
  isReady: (r, s) => !!r && r.length === s.data.steps.length,
  grade: (_s, r) => {
    const firstWrong = r.findIndex((v, i) => v !== i);
    return {
      correct: firstWrong === -1,
      feedback: firstWrong === -1 ? undefined : `Step ${firstWrong + 1} isn't in the right place yet.`,
    };
  },
  answer: (s) => s.data.steps.map((t, i) => `${i + 1}. ${t}`).join('\n'),
  validate: (d: any) => (Array.isArray(d?.steps) && d.steps.length >= 2 ? [] : ['needs at least two steps.']),
};

/* ---------- Fill the blank ---------- */

export interface FillData {
  /** Text with ___ where each blank goes. */
  text: string;
  /** Accepted answers per blank (case-insensitive). */
  answers: string[][];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

function FillRenderer({ screen, response = [], onChange, locked, result }: RendererProps<FillData, string[]>) {
  const parts = screen.data.text.split('___');
  return (
    <p className="fill">
      {parts.map((part, i) => (
        <span key={i}>
          {inline(part)}
          {i < parts.length - 1 && (
            <input
              className="fill-input"
              aria-label={`Blank ${i + 1}`}
              value={response[i] ?? ''}
              disabled={locked}
              data-verdict={result ? (screen.data.answers[i].some((a) => norm(a) === norm(response[i] ?? '')) ? 'correct' : 'wrong') : undefined}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              size={Math.max(6, (response[i] ?? '').length + 1)}
              onChange={(e) => {
                const next = [...response];
                next[i] = e.target.value;
                onChange(next);
              }}
            />
          )}
        </span>
      ))}
    </p>
  );
}

const fill: ExerciseType<FillData, string[]> = {
  label: 'Fill the blank',
  kind: 'recall',
  Renderer: FillRenderer,
  isReady: (r, sc) => !!r && sc.data.answers.every((_, i) => (r[i] ?? '').trim() !== ''),
  grade: (s, r) => {
    const ok = s.data.answers.map((alts, i) => alts.some((a) => norm(a) === norm(r[i] ?? '')));
    return { correct: ok.every(Boolean), feedback: ok.every(Boolean) ? undefined : `Blank ${ok.indexOf(false) + 1} isn't quite right.` };
  },
  answer: (s) => {
    let i = 0;
    return s.data.text.replace(/___/g, () => s.data.answers[i++][0]);
  },
  validate: (d: any) => {
    const blanks = (d?.text ?? '').split('___').length - 1;
    if (!blanks) return ['text has no ___ blanks.'];
    return Array.isArray(d?.answers) && d.answers.length === blanks ? [] : ['needs one list of answers per blank.'];
  },
};

/* ---------- Flashcard recall ---------- */

export interface FlashcardData {
  front: string;
  back: string;
}

function FlashcardRenderer({ screen, response, onChange, locked }: RendererProps<FlashcardData, 'knew' | 'not'>) {
  const [flipped, setFlipped] = useState(false);
  return (
    <div className="flashcard-wrap">
      <button type="button" className="flashcard" data-flipped={flipped} onClick={() => setFlipped(true)} aria-label={flipped ? 'Answer shown' : 'Show the answer'}>
        <span className="flashcard-face front">
          <span className="flashcard-text">{inline(screen.data.front)}</span>
          <span className="flashcard-tip">Think of the answer, then tap</span>
        </span>
        <span className="flashcard-face back">
          <span className="flashcard-text">{inline(screen.data.back)}</span>
        </span>
      </button>
      {flipped && !locked && response === undefined && (
        <div className="flashcard-actions">
          <button type="button" className="btn secondary pressable" onClick={() => onChange('not')}>Not yet</button>
          <button type="button" className="btn primary pressable" onClick={() => onChange('knew')}>I knew it</button>
        </div>
      )}
    </div>
  );
}

const flashcard: ExerciseType<FlashcardData, 'knew' | 'not'> = {
  label: 'Flashcard',
  kind: 'recall',
  selfGraded: true,
  Renderer: FlashcardRenderer,
  isReady: (r) => r !== undefined,
  grade: (_, r) => ({ correct: r === 'knew', feedback: r === 'knew' ? undefined : "No problem. It'll come back later in this lesson." }),
  answer: (s) => s.data.back,
  validate: (d: any) => (typeof d?.front === 'string' && typeof d?.back === 'string' ? [] : ['needs a front and a back.']),
};

export const corePack: ExerciseModule = {
  id: 'core',
  name: 'Core pack',
  version: 1,
  description: 'Exercise types that work for any subject.',
  types: { choice, scenario: { ...choice, label: 'Scenario' }, match, order, fill, flashcard },
  guidance: `Use "scenario" for applying a concept to a realistic situation and "choice" for checking understanding.
Every option needs a "why" that explains why it is right or wrong in one sentence.
Use "order" for processes, "match" and "flashcard" only for vocabulary and warm-ups, "fill" for key terms.`,
};
