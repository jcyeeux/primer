import type { ComponentType } from 'react';
import type { ExerciseScreen } from './types';

/**
 * The module contract. A module ships these five parts and nothing else,
 * so adding a subject never touches the core:
 *   1. schema (the `data` type + `validate`)   2. Renderer
 *   3. grade (on device, deterministic)        4. verify (before saving)
 *   5. guidance (instructions for the lesson generator)
 */

export interface GradeResult {
  correct: boolean;
  /** Why it's right or wrong, specific to what the learner chose. */
  feedback?: string;
  /** Extra output to show, e.g. what the code printed. */
  output?: string;
  /** The plain-language error first, then Python's original message. */
  error?: { plain: string; raw: string };
  /** Code couldn't run, so a simpler check was used. */
  fallback?: boolean;
  /** What the output should have been, shown next to the learner's output. */
  expected?: string;
  /** A different, also-valid approach (the model answer), shown for comparison. */
  alternative?: string;
  /** Each stated pass criterion and whether it was met. */
  criteria?: { label: string; ok: boolean }[];
}

export interface RendererProps<D = unknown, R = unknown> {
  screen: ExerciseScreen<D>;
  response: R | undefined;
  onChange: (r: R) => void;
  /** Locked after checking; the learner can't change the answer. */
  locked: boolean;
  result: GradeResult | null;
}

export interface ExerciseType<D = any, R = any> {
  label: string;
  /** Recall types are for vocabulary and warm-ups; production types make the learner do the skill. */
  kind: 'recall' | 'recognition' | 'production';
  Renderer: ComponentType<RendererProps<D, R>>;
  isReady: (response: R | undefined, screen: ExerciseScreen<D>) => boolean;
  grade: (screen: ExerciseScreen<D>, response: R) => Promise<GradeResult> | GradeResult;
  /** A short statement of the right answer, shown after two misses. */
  answer: (screen: ExerciseScreen<D>) => string;
  /** Returns problems with this exercise's shape; empty means valid. */
  validate: (data: unknown) => string[];
  /** Self-graded types (flashcards) skip the Check button. */
  selfGraded?: boolean;
}

export interface ExerciseModule {
  id: string;
  name: string;
  version: number;
  description: string;
  types: Record<string, ExerciseType>;
  guidance: string;
  /** Optional free-form sandbox, opened from examples on concept screens ("Try it"). */
  Playground?: ComponentType<{ initialCode: string }>;
}
