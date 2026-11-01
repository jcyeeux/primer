import type { ExerciseModule, ExerciseType } from './module';
import type { ExerciseScreen, Screen } from './types';
import { corePack } from '../modules/core-pack';
import { pythonModule } from '../modules/python';

const modules: ExerciseModule[] = [corePack, pythonModule];

export const moduleList = modules;

export function getModule(id: string): ExerciseModule | undefined {
  return modules.find((m) => m.id === id);
}

export function getExerciseType(screen: ExerciseScreen): ExerciseType | undefined {
  return getModule(screen.module)?.types[screen.exerciseType];
}

/** Checks a screen against the core schema and its module's schema. */
export function validateScreen(screen: Screen): string[] {
  const problems: string[] = [];
  if (!screen.id) problems.push('Screen is missing an id.');
  if (!screen.conceptId) problems.push(`${screen.id}: missing conceptId.`);
  if (screen.type === 'concept') {
    if (!screen.body) problems.push(`${screen.id}: concept screen has no body.`);
    return problems;
  }
  if (screen.type !== 'exercise') return [`${(screen as Screen).id}: unknown screen type.`];
  const type = getExerciseType(screen);
  if (!type) return [`${screen.id}: no module provides "${screen.module}/${screen.exerciseType}".`];
  if (!screen.prompt) problems.push(`${screen.id}: missing prompt.`);
  if (!screen.hint) problems.push(`${screen.id}: missing hint.`);
  if (!screen.explanation) problems.push(`${screen.id}: missing explanation.`);
  return problems.concat(type.validate(screen.data).map((p) => `${screen.id}: ${p}`));
}
