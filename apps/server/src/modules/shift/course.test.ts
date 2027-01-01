import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { assertPublicTaskSafe, type PublicTaskInstance, type TaskDefinition } from '@synopsis/content-engine';
import { TrainingStore } from '../equipment/trainingStore.js';
import { CourseService } from './course.js';

const content = resolve(import.meta.dirname, '../../../../../content');
const bank: TaskDefinition[] = JSON.parse(readFileSync(resolve(content, 'tasks/kn01_level1_templates.json'), 'utf8')).tasks;
const wording: Record<string, { options?: string[] }> =
  JSON.parse(readFileSync(resolve(content, 'course/kn01_practice.ru.json'), 'utf8'));
const player = 'student';
type Session = ReturnType<CourseService['get']>;

async function load(store: TrainingStore) {
  const course = new CourseService(store);
  await course.init(content);
  return course;
}

// Match visible labels to the approved bank, independently of the server's seed and shuffle.
function answer(task: PublicTaskInstance, right = true) {
  const def = bank.find(t => t.id === task.definitionId)!;
  const expected = def.answer!.value;
  const payload = task.payload!;
  switch (task.response.kind) {
    case 'numeric': return { value: Number(expected) + (right ? 0 : 100) };
    case 'choice': {
      const options = payload.options as { id: number; label: string }[];
      const label = (wording[def.id]?.options ?? def.payload!.options!)[Number(expected)];
      return { choiceIndex: options.find(option => (option.label === label) === right)!.id };
    }
    case 'sequence': {
      const steps = payload.steps as { id: number; label: string }[];
      const order = def.correct_order!.map(i => steps.find(step => step.label === def.steps![i])!.id);
      return { order: right ? order : order.reverse() };
    }
    case 'findError': {
      const stations = payload.stations as { id: string }[];
      return { stationId: stations.find(station => (station.id === expected) === right)!.id };
    }
    default: assert.fail('Неизвестный тип ' + task.response.kind);
  }
}

async function finish(course: CourseService, initial: Session, errors = 0) {
  let run = initial;
  const malformed = new Map<string, unknown>([
    ['numeric', { value: '0' }], ['sequence', { order: [0, 0, 1] }], ['findError', { stationId: 'unknown' }],
  ]);
  while (run.task) {
    const { task, id, answered } = run;
    assertPublicTaskSafe(task);
    assert.doesNotMatch(JSON.stringify(task), /"(seed|correct|correctAnswer|expected|explanation|sources)":/);
    assert.equal(run.review.length, run.stageId === 'shift_exam' ? 0 : answered);
    if (malformed.has(task.response.kind)) {
      await assert.rejects(course.answer(player, id, task.instanceId, malformed.get(task.response.kind)), { status: 400 });
      malformed.delete(task.response.kind);
    }
    run = await course.answer(player, id, task.instanceId, answer(task, answered >= errors));
    assert.equal(run.answered, answered + 1);
  }
  assert.equal(run.review.length, run.total);
  assert.equal(run.review.filter(item => !item.correct).length, errors);
  return run;
}

test('Карта и бланк изолированы по игрокам, второй ключ старта работает и после завершения', async () => {
  const store = new TrainingStore();
  const course = await load(store);
  const before = course.map('other');
  const a = randomUUID(), b = randomUUID();
  await assert.rejects(course.start(player, 'shift_exam', a), { status: 403 });
  await assert.rejects(course.start(player, 'shift_c1', 'short'), { status: 400 });
  const [one, two] = await Promise.all([course.start(player, 'shift_c1', a), course.start(player, 'shift_c1', b)]);
  assert.deepEqual(one, two);
  assert.deepEqual(one.review, []);
  assert.equal(course.map(player)[0].activeId, one.id);
  assert.equal(course.map('other')[0].activeId, null);
  assert.throws(() => course.get('other', one.id), { status: 404 });
  await assert.rejects(course.answer('other', one.id, one.task!.instanceId, answer(one.task!)), { status: 404 });
  await assert.rejects(course.start(player, 'shift_c2', b), { status: 409 });
  const completed = await finish(course, one);
  const reopened = await load(store);
  assert.deepEqual(await reopened.start(player, 'shift_c1', a), completed);
  assert.deepEqual(await reopened.start(player, 'shift_c1', b), completed);
  assert.equal(reopened.map(player)[0].activeId, null);
  assert.equal(reopened.map(player)[0].lastId, completed.id);
  assert.equal(Object.keys(store.read().courseRuns!).length, 1);
  assert.deepEqual(reopened.map('other'), before);
  assert.notEqual((await reopened.start('other', 'shift_c1', a)).id, one.id);
  await load(store);
});

test('Отказ записи и неверные поля не сдвигают задачу, два параллельных ответа учитываются один раз', async () => {
  let rejectWrite = false;
  const store = new TrainingStore({ writeSnapshot: async () => { if (rejectWrite) throw Error('disk'); } });
  const course = await load(store);
  const run = await course.start(player, 'shift_c1', randomUUID());
  const submit = (value: unknown) => course.answer(player, run.id, run.task!.instanceId, value);
  const value = answer(run.task!);
  for (const invalid of [null, [], {}, { choiceIndex: -1 }, { ...value, correct: true }]) {
    await assert.rejects(submit(invalid), { status: 400 });
  }
  rejectWrite = true;
  await assert.rejects(submit(value), /disk/);
  assert.deepEqual(course.get(player, run.id), run);
  rejectWrite = false;
  const [one, two] = await Promise.all([submit(value), submit(value)]);
  assert.deepEqual(one, two);
  assert.equal(one.answered, 1);
  await assert.rejects(submit(answer(run.task!, false)), { status: 409 });
  assert.deepEqual((await load(store)).get(player, run.id), one);
});

test('Пять смен и итоговая практика, порог 11/12, раскрытие разбора и целостность журнала', async () => {
  const store = new TrainingStore();
  const course = await load(store);
  const initial = store.read();
  const map = course.map(player);
  assert.deepEqual(map.map(stage => stage.total), [6, 6, 6, 6, 4, 12]);
  assert.equal(map[5].minimum, 11);
  for (const stage of map.slice(0, 5)) {
    const completed = await finish(course, await course.start(player, stage.id, randomUUID()));
    assert.equal(completed.passed, true);
  }
  const exam = () => course.start(player, 'shift_exam', randomUUID());
  const failed = await finish(course, await exam(), 2);
  assert.equal(failed.passed, false);
  assert.equal(course.map(player)[5].done, false);
  const passed = await finish(course, await exam(), 1);
  assert.equal(passed.passed, true);
  const reopened = await load(store);
  assert.deepEqual(reopened.get(player, failed.id), failed);
  assert.equal(reopened.map(player)[5].best, 11);
  const { courseRuns, ...rest } = store.read();
  assert.deepEqual(rest, initial, 'Курс не меняет экипировку и не выдаёт награды');

  const corrupt = async (change: (runs: NonNullable<typeof courseRuns>) => void, error: RegExp) => {
    const broken = new TrainingStore();
    await broken.transaction(state => {
      state.courseRuns = structuredClone(courseRuns!);
      change(state.courseRuns);
    });
    await assert.rejects(load(broken), error);
  };
  await corrupt(runs => { runs[passed.id].correct--; }, /запись курса/);
  await corrupt(runs => { runs[passed.id].requestIds = runs[failed.id].requestIds; }, /ключ запуска курса/);
  await corrupt(runs => {
    for (const run of Object.values(runs)) if (run.stageId !== 'shift_exam') delete runs[run.id];
  }, /запись курса/);
});
