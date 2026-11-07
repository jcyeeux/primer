/**
 * Content schema shared by every subject. The core never inspects `data`;
 * each module owns the shape of its own exercise types.
 */

export type ModuleId = string;

export interface Course {
  id: string;
  title: string;
  subject: string;
  description: string;
  /** Modules enabled for this course. Exercises from disabled modules are hidden, not deleted. */
  modules: ModuleId[];
  concepts: Concept[];
  sessions: Session[];
  /** true for courses the learner imported (can be removed). */
  imported?: boolean;
}

export interface Session {
  id: string;
  title: string;
  summary: string;
  sourceFiles: string[];
  /** When the learner added this session (ISO date). Absent for built-in sessions. */
  addedAt?: string;
  version: number;
  lessons: Lesson[];
}

export interface Lesson {
  id: string;
  title: string;
  summary: string;
  /** 'project' marks the mini project that closes a session. */
  kind?: 'lesson' | 'project';
  conceptIds: string[];
  screens: Screen[];
}

export interface Concept {
  id: string;
  name: string;
  definition: string;
  firstTaughtIn: string;
}

export interface ConceptScreen {
  id: string;
  type: 'concept';
  conceptId: string;
  title?: string;
  body: string;
  code?: string;
  /** Where an analogy stops being accurate. */
  caveat?: string;
  sourceRef?: string;
  /** Content added beyond the source materials. */
  extraContext?: boolean;
}

export interface ExerciseScreen<D = unknown> {
  id: string;
  type: 'exercise';
  module: ModuleId;
  moduleVersion?: number;
  exerciseType: string;
  conceptId: string;
  difficulty: 1 | 2 | 3;
  prompt: string;
  hint: string;
  explanation: string;
  sourceRef?: string;
  data: D;
}

export type Screen = ConceptScreen | ExerciseScreen;

/** Hidden tests for code exercises. Tests check behaviour, never the exact text typed. */
export interface CodeTests {
  /** Expected printed output (compared line by line, ignoring trailing spaces). */
  stdout?: string;
  /** Hidden checks on final values. Secondary: they never fail a matching output. */
  asserts?: { code: string; message: string }[];
  /**
   * Stated pass criteria, shown to the learner before they answer. Always graded.
   * `code` is a Python expression run after the learner's code. `uses("float")` checks
   * the method: true when their code calls float().
   */
  requirements?: { code: string; message: string }[];
}
