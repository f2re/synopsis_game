import { randomInt, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertPublicTaskSafe, createTaskInstance, validateTaskAnswer, type TaskDefinition, type PublicTaskInstance } from '@synopsis/content-engine';
import type { TrainingState } from '../equipment/model.js';
import type { TrainingStore } from '../equipment/trainingStore.js';
import { LEVEL_ONE_MAX_START_KEYS, LEVEL_ONE_PACK, LEVEL_ONE_REQUEST_ID } from './levelOneRules.js';
import { ShiftError } from './shiftService.js';

// A practice route only. Do not infer mastery, rewards or a licence from these runs.
const revision = 'kn01-practice-v1';
const extraPractice = ['tmpl_c1_header_order', 'tmpl_c1_utc_hour', 'tmpl_c2_negative_dewpoint',
  'tmpl_c3_station_pressure_decode', 'tmpl_c4_cloud_cover_octas', 'tmpl_c5_section_order'];

interface Stage {
  id: string;
  number: number;
  title: string;
  requires: string[];
  tasks: TaskDefinition[];
  minimum: number;
}
interface Plan {
  id: string;
  number: number;
  title: string;
  prerequisites?: string[];
  task_slots: unknown[];
  pass_threshold_accuracy?: number;
}
interface Answer { value?: number; choiceIndex?: number; stationId?: string; order?: number[] }
interface Option { id: number; label: string }
export interface CourseRun {
  id: string;
  revision: string;
  userId: string;
  requestIds: string[];
  seed: number;
  stageId: string;
  answers: Answer[];
  correct: number;
}

function invalid(): never {
  throw new ShiftError(400, 'Проверьте формат ответа.', 'invalid_course_answer');
}

function adjudicate(run: CourseRun, stage: Stage, index: number, raw: unknown) {
  const { definition, publicTask, validationContext } = taskAt(run, stage, index);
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

function taskAt(run: CourseRun, stage: Stage, index: number) {
  const definition = stage.tasks[index];
  const built = createTaskInstance(definition, {
    seed: run.seed + index, instanceId: run.id + ':' + (index + 1), contentPack: LEVEL_ONE_PACK,
  });
  const task = built.publicTask;
  assertPublicTaskSafe(task);
  return { definition, ...built };
}

function session(run: CourseRun, stage: Stage) {
  const answered = run.answers.length;
  const total = stage.tasks.length;
  const complete = answered === total;
  const task: PublicTaskInstance | null = complete ? null : taskAt(run, stage, answered).publicTask;
  return {
    id: run.id, stageId: stage.id, answered, total, task,
    passed: complete && run.correct >= stage.minimum,
    review: stage.minimum && !complete ? [] : run.answers.map((answer, i) => adjudicate(run, stage, i, answer)),
  };
}

export class CourseService {
  private readonly stages = new Map<string, Stage>();
  constructor(private readonly store: TrainingStore) {}

  async init(root: string) {
    const read = async (file: string) => JSON.parse(await readFile(join(root, file), 'utf8'));
    const [plan, pack, bank, wording] = await Promise.all([
      read('levels/kn01_level1.json'), read('packs/kn01_level1.json'), read('tasks/kn01_level1_templates.json'),
      read('course/kn01_practice.ru.json'),
    ]);
    if (pack.id + '@' + pack.version !== LEVEL_ONE_PACK || pack.status !== 'approved' || pack.level_id !== plan.level_id
      || !pack.review?.publication_allowed || pack.review.independent_verification !== 'passed'
      || pack.review.methodical !== 'passed' || pack.review.source_check !== 'passed') throw Error('Пакет курса не утверждён');
    this.stages.clear();
    for (const item of plan.shifts as Plan[]) {
      const final = item.id === 'shift_exam';
      const block = pack.shifts.find((v: { shift_id: string }) => v.shift_id === item.id);
      const ids: string[] = block.slots.map((s: { template_id: string }) => s.template_id);
      if (final) ids.push(...extraPractice);
      const requires = item.prerequisites ?? [];
      if (ids.length !== item.task_slots.length || new Set(ids).size !== ids.length || this.stages.has(item.id)
        || !requires.every(id => this.stages.has(id)) || (final && item.pass_threshold_accuracy !== 0.85)) {
        throw Error('Неверный план смены ' + item.id);
      }
      const tasks = ids.map(id => {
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
      });
      this.stages.set(item.id, { id: item.id, number: item.number, requires, tasks,
        title: item.title.split(': ').at(-1)!, minimum: Math.ceil(tasks.length * (item.pass_threshold_accuracy ?? 0)) });
    }
    const runs = this.store.read().courseRuns;
    if (runs === undefined) return;
    if (!runs || typeof runs !== 'object' || Array.isArray(runs)) throw Error('Неверный формат журнала курса');
    const active = new Set<string>();
    const keys = new Set<string>();
    const completed = new Set<string>();
    for (const [id, run] of Object.entries(runs)) {
      const stage = this.stages.get(run.stageId);
      const key = run.userId + ':' + run.stageId;
      if (!stage || id !== run.id || typeof run.userId !== 'string' || !run.userId || run.revision !== revision
        || !Array.isArray(run.requestIds) || !run.requestIds.length || run.requestIds.length > LEVEL_ONE_MAX_START_KEYS
        || stage.requires.some(req => !completed.has(run.userId + ':' + req))
        || !Number.isSafeInteger(run.seed) || run.seed < 1 || !Array.isArray(run.answers) || run.answers.length > stage.tasks.length
        || run.answers.filter((v, i) => adjudicate(run, stage, i, v).correct).length !== run.correct
        || (run.answers.length < stage.tasks.length && active.has(key))) throw Error('Повреждена запись курса ' + id);
      for (const requestId of run.requestIds) {
        const startKey = run.userId + ':' + requestId;
        if (typeof requestId !== 'string' || !LEVEL_ONE_REQUEST_ID.test(requestId) || keys.has(startKey)) {
          throw Error('Повреждён ключ запуска курса ' + id);
        }
        keys.add(startKey);
      }
      if (run.answers.length < stage.tasks.length) active.add(key);
      else if (run.correct >= stage.minimum) completed.add(key);
    }
  }

  map(userId: string, state: TrainingState = this.store.read()) {
    const runs = Object.values(state.courseRuns ?? {}).filter(r => r.userId === userId);
    const done = new Set<string>();
    return [...this.stages.values()].map(({ id, number, title, tasks, minimum, requires }) => {
      const own = runs.filter(r => r.stageId === id);
      const finished = own.filter(r => r.answers.length === tasks.length);
      const active = own.find(r => r.answers.length < tasks.length);
      const best = finished.reduce<number | null>((n, r) => Math.max(n ?? 0, r.correct), null);
      if (best !== null && best >= minimum) done.add(id);
      return { id, number, title, minimum, total: tasks.length, best, done: done.has(id),
        missing: requires.filter(req => !done.has(req)), answered: active?.answers.length ?? null, activeId: active?.id ?? null,
        lastId: finished.at(-1)?.id ?? null };
    });
  }

  start(userId: string, stageId: string, requestId: unknown) {
    return this.store.transaction(state => {
      if (typeof requestId !== 'string' || !LEVEL_ONE_REQUEST_ID.test(requestId)) {
        throw new ShiftError(400, 'Неверный ключ запуска.', 'course_request_id');
      }
      const stage = this.stages.get(stageId);
      if (!stage) throw new ShiftError(404, 'Смена не найдена.', 'course_missing');
      const runs = state.courseRuns ??= {};
      const own = Object.values(runs).filter(r => r.userId === userId);
      const replay = own.find(r => r.requestIds.includes(requestId));
      if (replay && replay.stageId !== stageId) throw new ShiftError(409, 'Ключ уже использован.', 'course_key_conflict');
      const existing = replay ?? own.find(r => r.stageId === stageId && r.answers.length < stage.tasks.length);
      if (existing) {
        if (!replay) {
          if (existing.requestIds.length >= LEVEL_ONE_MAX_START_KEYS) {
            throw new ShiftError(409, 'Слишком много ключей запуска. Продолжите с карты.', 'course_start_limit');
          }
          existing.requestIds.push(requestId);
        }
        return session(existing, stage);
      }
      if (this.map(userId, state).find(s => s.id === stageId)!.missing.length) {
        throw new ShiftError(403, 'Сначала завершите предыдущие смены.', 'course_locked');
      }
      const id = randomUUID();
      runs[id] = { id, revision, stageId, userId, requestIds: [requestId], seed: randomInt(1, 1_000_000_000), answers: [], correct: 0 };
      return session(runs[id], stage);
    });
  }

  private owned(state: TrainingState, userId: string, id: string) {
    const run = state.courseRuns?.[id];
    if (!run || run.userId !== userId) throw new ShiftError(404, 'Прохождение не найдено.', 'course_missing');
    return run;
  }

  get(userId: string, id: string) {
    const run = this.owned(this.store.read(), userId, id);
    return session(run, this.stages.get(run.stageId)!);
  }

  answer(userId: string, id: string, instanceId: unknown, raw: unknown) {
    return this.store.transaction(state => {
      const run = this.owned(state, userId, id);
      const stage = this.stages.get(run.stageId)!;
      const i = run.answers.length;
      if (i >= stage.tasks.length || instanceId !== id + ':' + (i + 1)) {
        if (i && instanceId === id + ':' + i && JSON.stringify(raw) === JSON.stringify(run.answers[i - 1])) {
          return session(run, stage);
        }
        throw new ShiftError(409, 'Бланк уже изменился. Откройте смену с карты.', 'course_stale');
      }
      const result = adjudicate(run, stage, i, raw);
      run.answers.push(structuredClone(raw as Answer));
      if (result.correct) run.correct++;
      return session(run, stage);
    });
  }
}
