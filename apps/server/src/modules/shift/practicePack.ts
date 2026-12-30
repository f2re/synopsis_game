import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertPublicTaskSafe, createTaskInstance, validateTaskAnswer, type TaskDefinition } from '@synopsis/content-engine';
import { LEVEL_ONE_PACK } from './levelOneRules.js';
import { ShiftError } from './shiftService.js';

export interface Answer { value?: number; choiceIndex?: number; stationId?: string; order?: number[] }
interface Option { id: number; label: string }

/** One source of approved definitions and Russian practice wording for course and arena. */
export async function loadPracticePack(root: string) {
  const read = async (file: string) => JSON.parse(await readFile(join(root, file), 'utf8'));
  const [plan, pack, bank, wording] = await Promise.all([
    read('levels/kn01_level1.json'), read('packs/kn01_level1.json'), read('tasks/kn01_level1_templates.json'),
    read('course/kn01_practice.ru.json'),
  ]);
  if (pack.id + '@' + pack.version !== LEVEL_ONE_PACK || pack.status !== 'approved' || pack.level_id !== plan.level_id
    || !pack.review?.publication_allowed || pack.review.independent_verification !== 'passed'
    || pack.review.methodical !== 'passed' || pack.review.source_check !== 'passed') throw Error('Пакет курса не утверждён');
  function definitionOf(id: string): TaskDefinition {
    const task = bank.tasks.find((t: TaskDefinition) => t.id === id);
    if (!pack.tasks.includes(id) || !task?.review?.publication_allowed || !task.review.method_reviewed
      || !task.review.source_checked || !task.sources?.length || task.method_profile !== pack.method_profile) {
      throw Error('Задание не проверено ' + id);
    }
    // Only practice copy may change. Keep all ids, validation data, numeric values and answer indices.
    const patch = wording[id];
    if (!patch) return task as TaskDefinition;
    const copy = structuredClone(task);
    if (patch.question) {
      copy.question = patch.question;
      if (copy.payload.prompt) copy.payload.prompt = patch.question;
    }
    if (patch.explanation) copy.explanation = patch.explanation;
    if (patch.locator) copy.sources[0].locator = patch.locator;
    if (patch.options) {
      if (patch.options.length !== copy.payload.options.length) throw Error('Число вариантов ' + id);
      copy.payload.options = patch.options;
    }
    if (patch.stationNames) {
      copy.payload.stations.forEach((s: { name: string }, i: number) => { s.name = patch.stationNames[i]; });
    }
    return copy as TaskDefinition;
  }
  return { plan, pack, definitionOf };
}

function invalid(): never {
  throw new ShiftError(400, 'Проверьте формат ответа.', 'invalid_course_answer');
}

export function reviewPracticeTask(task: ReturnType<typeof buildPracticeTask>, raw: unknown) {
  const { definition, publicTask, validationContext } = task;
  if (!raw || Array.isArray(raw) || typeof raw !== 'object' || Object.keys(raw).length !== 1) invalid();
  const { value, choiceIndex, stationId, order } = raw as Answer;
  const payload = publicTask.payload!;
  const unit = publicTask.response.unit ? ' ' + publicTask.response.unit : '';
  let selected: string;
  switch (publicTask.response.kind) {
    case 'numeric':
      if (typeof value !== 'number' || !Number.isFinite(value)) invalid();
      selected = String(value).replace('.', ',') + unit;
      break;
    case 'choice': {
      const option = (payload.options as Option[]).find(x => x.id === choiceIndex);
      if (!option) invalid();
      selected = option.label;
      break;
    }
    case 'sequence': {
      const steps = payload.steps as Option[];
      if (!Array.isArray(order) || order.length !== steps.length || new Set(order).size !== steps.length) invalid();
      selected = order.map(id => steps.find(x => x.id === id)?.label ?? invalid()).join(' → ');
      break;
    }
    case 'findError': {
      const station = (payload.stations as { id: string; name: string }[]).find(x => x.id === stationId);
      if (!station) invalid();
      selected = station.name;
      break;
    }
    default: invalid();
  }
  const { correct, correctAnswer } = validateTaskAnswer(definition, validationContext, raw);
  const expected = Array.isArray(correctAnswer) ? correctAnswer.join(' → ')
    : typeof correctAnswer === 'number' ? String(correctAnswer).replace('.', ',') + unit : String(correctAnswer);
  return { question: publicTask.question, selected, correct, expected, explanation: definition.explanation,
    sources: definition.sources!.map(({ source_id, locator }) => ({ sourceId: source_id, locator })) };
}

export function buildPracticeTask(definition: TaskDefinition, seed: number, instanceId: string) {
  const built = createTaskInstance(definition, {
    seed, instanceId, contentPack: LEVEL_ONE_PACK,
  });
  const task = built.publicTask;
  assertPublicTaskSafe(task);
  return { definition, ...built };
}
