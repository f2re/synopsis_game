import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';
import { assertPublicTaskSafe, type PublicTaskInstance, type TaskDefinition } from '@synopsis/content-engine';
import { ArenaService } from './arenaService.js';
import { DEFAULT_AVATAR } from '../identity/model.js';

const contentRoot = resolve(import.meta.dirname, '../../../../../content');
const bank: TaskDefinition[] = JSON.parse(readFileSync(join(contentRoot, 'tasks/kn01_level1_templates.json'), 'utf8')).tasks;
const wording: Record<string, { options?: string[] }> =
  JSON.parse(readFileSync(join(contentRoot, 'course/kn01_practice.ru.json'), 'utf8'));

type Room = NonNullable<Awaited<ReturnType<ArenaService['handle']>>['room']>;
type Player = Parameters<ArenaService['handle']>[0];
const player = (i: number): Player => ({
  id: 'private-id-' + i, displayName: 'Игрок ' + i, groupId: 'private-group', roles: ['student'], status: 'active',
  avatar: { ...DEFAULT_AVATAR, top: i % 2 ? 'top.sweater' : 'top.hoodie' },
});
const create = (mode = 'duel') => ({ action: 'create', requestId: randomUUID(), mode });
const enter = (code: string) => ({ action: 'join', requestId: randomUUID(), code });
const leave = (code: string) => ({ action: 'leave', code });

function response(task: PublicTaskInstance, correct: boolean) {
  const def = bank.find(d => d.id === task.definitionId)!;
  const expected = Number(def.answer!.value);
  if (task.response.kind === 'numeric') return { value: correct ? expected : expected + 100 };
  const options = task.payload!.options as { id: number; label: string }[];
  const label = (wording[def.id]?.options ?? def.payload!.options!)[expected];
  return { choiceIndex: options.find(o => (o.label === label) === correct)!.id };
}

function answer(room: Room, correct = true) {
  const task = room.pairs.find(p => p.task)!.task!;
  return { action: 'answer', code: room.code, instanceId: task.instanceId, answer: response(task, correct) };
}

async function setup(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'arena-'));
  t.after(() => rm(dir, { force: true, recursive: true }));
  const storePath = join(dir, 'rooms.json');
  let now = 100000;
  const load = async () => {
    const game = new ArenaService({ storePath, contentRoot, now: () => now });
    await game.init();
    return game;
  };
  let service = await load();
  const run = (i: number, raw?: unknown) => service.handle(player(i), raw).then(v => v.room);
  const get = async (i: number, raw?: unknown) => {
    const room = await run(i, raw);
    assert.ok(room);
    return room;
  };
  const start = async (size = 2, mode = size === 4 ? 'cup' : 'duel') => {
    const { code } = await get(0, create(mode));
    for (let i = 1; i < size; i++) await get(i, enter(code));
    return get(0);
  };
  const round = async (i: number, j: number, a = true, b = true, gap = 0) => {
    const first = await get(i);
    const second = await get(j);
    await get(i, answer(first, a));
    now += gap;
    return get(j, answer(second, b));
  };
  return { storePath, service, run, get, start, round, step(ms: number) { now += ms; }, async restart() { service = await load(); } };
}

test('Группа, роли, владельцы, конкурирующие входы и повторы запуска', async t => {
  const f = await setup(t);
  const user = player(0);
  for (const denied of [{ ...user, groupId: '  ' }, { ...user, roles: ['display', 'student'] } as Player,
    { ...user, status: 'disabled' } as Player, { ...user, roles: [] }]) {
    await assert.rejects(f.service.handle(denied, create()), { status: 403 });
  }
  for (const malformed of [null, {}, create('fake'), { ...create(), uid: user.id }, { ...create(), requestId: 'bad' }]) {
    await assert.rejects(f.run(0, malformed), { status: 400 });
  }
  const request = create();
  const [initial, replay] = await Promise.all([f.get(0, request), f.get(0, request)]);
  assert.deepEqual(initial, replay);
  const { code } = initial;
  assert.equal(initial.status, 'waiting');
  assert.equal((await f.service.handle({ ...user, groupId: 'other' })).room, null);
  await assert.rejects(f.service.handle({ ...player(1), groupId: 'other' }, enter(code)), { status: 404 });
  await assert.rejects(f.get(0, enter(code)), { status: 409 });
  await assert.rejects(f.get(0, { ...request, mode: 'cup' }), { status: 409 });
  const seating = await Promise.allSettled([f.get(1, enter(code.toLowerCase())), f.get(2, enter(code))]);
  assert.deepEqual(seating.map(s => s.status), ['fulfilled', 'rejected']);
  assert.equal(await f.run(2), null);
  await assert.rejects(f.run(2, answer(await f.get(1))), { status: 404 });
  assert.equal(await f.run(0, leave(code)), null);
  assert.equal(await f.run(0, leave(code)), null);
  await f.restart();
  assert.equal(await f.run(0, request), null);
  const next = await f.get(0, create());
  assert.notEqual(next.code, code);
  await assert.rejects(f.run(0, leave(code)), { status: 404 });
  assert.deepEqual(await f.get(0), next);
});

test('Закрытый ответ, возобновление с диска и неизменяемый выбор без раннего раскрытия результата', async t => {
  const f = await setup(t);
  const start = await f.start();
  const task = start.pairs[0].task!;
  assertPublicTaskSafe(task);
  assert.deepEqual((await f.get(1)).pairs[0].task, task);
  const click = answer(start);
  for (const malformed of [{ choiceIndex: 99 }, { value: 0 }, { choiceIndex: 0, correct: true }, {}, null]) {
    await assert.rejects(f.run(0, { ...click, answer: malformed }), { status: 400 });
  }
  assert.deepEqual(await f.get(0), start);
  const [locked, retry] = await Promise.all([f.get(0, click), f.get(0, click)]);
  assert.deepEqual(locked, retry);
  await assert.rejects(f.run(0, answer(start, false)), { status: 409 });
  await f.restart();
  assert.deepEqual(await f.get(0), locked);
  for (const room of [locked, await f.get(1)]) {
    assert.deepEqual(room.pairs[0].submitted, [true, false]);
    assert.deepEqual(room.pairs[0].score, [0, 0]);
    assert.deepEqual(room.pairs[0].review, []);
    assert.doesNotMatch(JSON.stringify(room), /private-|"(secret|uid|seed|expected|correct|answer|selected|explanation|requestId)"/);
  }
  const closed = await f.get(1, answer(start, false));
  const pair = closed.pairs[0];
  assert.equal(pair.round, 2);
  assert.deepEqual(pair.score, [1, 0]);
  assert.deepEqual(pair.review[0].correct, [true, false]);
  assert.ok(pair.review[0].explanation && pair.review[0].sources.length);
  assert.notEqual(pair.review[0].selected, pair.review[0].expected);
  const mine = await f.get(0, click);
  assert.equal(mine.pairs[0].review[0].selected, pair.review[0].expected);
  assert.deepEqual(mine.pairs[0].submitted, [false, false]);
  assert.notEqual(mine.pairs[0].task!.instanceId, task.instanceId);
  assert.notEqual(mine.pairs[0].task!.definitionId, task.definitionId);
  await f.round(0, 1, false, true);
  const result = await f.round(0, 1);
  assert.equal(result.status, 'finished');
  assert.equal(result.pairs[0].reason, 'draw');
  assert.equal(result.winner, null);
  assert.equal(result.pairs[0].task, null);
  await f.restart();
  assert.deepEqual(await f.get(1), result);
});

test('Точный дедлайн, пропуски, длительный разрыв и истечение комнаты ожидания', async t => {
  const f = await setup(t);
  const waiting = await f.get(0, create());
  f.step(600_000);
  await assert.rejects(f.run(1, enter(waiting.code)), { status: 409 });
  assert.equal((await f.get(0)).status, 'expired');
  await f.run(0, leave(waiting.code));
  const duel = await f.start();
  f.step(44_999);
  await f.get(0, answer(duel, false));
  f.step(1);
  await assert.rejects(f.run(1, answer(duel)), { status: 409 });
  const expired = await f.get(1);
  assert.deepEqual(expired.pairs[0].review[0].correct, [false, null]);
  assert.equal(expired.pairs[0].deadline, duel.pairs[0].deadline! + 45_000);
  f.step(90_000);
  await f.restart();
  const end = await f.get(1);
  assert.equal(end.status, 'finished');
  assert.equal(end.winner, 0);
  assert.equal(end.pairs[0].reason, 'timeout');
  assert.deepEqual(end.pairs[0].review[2].correct, [null, null]);
  f.step(86_400_000);
  assert.equal(await f.run(0), null);
});

test('Кубок, параллельные полуфиналы, личные разборы и финал с нулевым счётом на старте', async t => {
  const f = await setup(t);
  const cup = await f.start(4);
  assert.equal(cup.pairs[1].task, null);
  assert.equal((await f.get(3)).pairs[0].task, null);
  await assert.rejects(f.run(3, answer(cup)), { status: 409 });
  for (let i = 0; i < 3; i++) await f.round(0, 1, true, false);
  const paused = await f.get(0);
  assert.equal(paused.status, 'active');
  assert.equal(paused.pairs[0].winner, 0);
  assert.equal(paused.pairs[1].task, null);
  assert.deepEqual((await f.get(3)).pairs[0].review, []);
  for (let i = 0; i < 3; i++) await f.round(2, 3, false, true);
  const final = await f.get(3);
  assert.deepEqual(final.pairs[2].seats, [0, 3]);
  assert.deepEqual(final.pairs[2].score, [0, 0]);
  assert.equal((await f.get(1)).pairs[2].task, null);
  await assert.rejects(f.run(1, answer(final)), { status: 409 });
  await f.restart();
  assert.deepEqual(await f.get(3), final);
  for (let i = 0; i < 3; i++) await f.round(0, 3, false, true);
  const end = await f.get(0);
  assert.equal(end.winner, 3);
  assert.equal(end.status, 'finished');
  assert.deepEqual((await f.get(2)).pairs[2].review, []);
  assert.deepEqual(end.pairs.map(p => p.reason), ['score', 'score', 'score']);
});

test('Пятый раунд, жеребьёвка, преимущество по времени и ничья в финале без бесконечной переигровки', async t => {
  const f = await setup(t);
  await f.start(4);
  const tasks = new Set<string>();
  for (const [a, b, count] of [[0, 1, 5], [2, 3, 4]]) {
    for (let i = 0; i < count; i++) {
      const active = (await f.get(a)).pairs.find(p => p.task)!;
      tasks.add(active.task!.definitionId);
      await f.round(a, b, true, true, a === 2 && i === 0 ? 2000 : 0);
    }
  }
  const final = await f.get(2);
  assert.deepEqual(final.pairs.map(p => p.reason), ['lot', 'tiebreak', null]);
  assert.deepEqual(final.pairs[1].seconds, [0, 2]);
  const [first, second] = final.pairs[2].seats;
  assert.equal(second, 2);
  await f.restart();
  assert.deepEqual(await f.get(2), final);
  for (let i = 0; i < 4; i++) {
    tasks.add((await f.get(second)).pairs[2].task!.definitionId);
    await f.round(first, second);
  }
  assert.equal(tasks.size, 13);
  const end = await f.get(second);
  assert.equal(end.status, 'finished');
  assert.equal(end.pairs[2].reason, 'draw');
  assert.equal(end.winner, null);
});

test('Выход из очереди, сдача пары и уход победителя до финала', async t => {
  const f = await setup(t);
  const { code } = await f.get(0, create('cup'));
  await f.get(1, enter(code));
  await f.run(0, leave(code));
  assert.equal((await f.get(1)).me, 0);
  await assert.rejects(f.run(0, enter(code)), { status: 409 });
  for (const i of [2, 3, 4]) await f.get(i, enter(code));
  const game = await f.get(1);
  await f.run(1, answer(game));
  await f.run(2, leave(code));
  const won = await f.get(1);
  assert.equal(won.pairs[0].reason, 'forfeit');
  assert.equal(won.pairs[0].winner, 0);
  assert.deepEqual(won.pairs[0].review, []);
  await f.run(1, leave(code));
  await f.run(3, leave(code));
  const end = await f.get(4);
  assert.equal(end.status, 'finished');
  assert.equal(end.pairs.length, 2);
  assert.equal(end.winner, 3);
});

test('Отключение всех четырёх, оба полуфинала без ответов закрываются без победителя', async t => {
  const f = await setup(t);
  await f.start(4);
  f.step(135_000);
  await f.restart();
  const end = await f.get(0);
  assert.equal(end.status, 'finished');
  assert.equal(end.winner, null);
  assert.deepEqual(end.pairs.map(p => p.reason), ['timeout', 'timeout']);
});

test('Сбой записи не засчитывает ответ, повреждённый журнал не сбрасывается молча', async t => {
  const f = await setup(t);
  const duel = await f.start();
  const text = await readFile(f.storePath, 'utf8');
  await rm(f.storePath);
  await mkdir(f.storePath);
  await assert.rejects(f.run(0, answer(duel)));
  assert.deepEqual(await f.get(0), duel);
  await rm(f.storePath, { recursive: true });
  await writeFile(f.storePath, text.replace('"revision":"', '"revision":"invalid'));
  await assert.rejects(f.restart(), /Несовместимая запись/);
});

test('Последний участник успел войти до отмены ожидания — это не сдача', async t => {
  const f = await setup(t);
  const cancel = (code:string) => ({ action:'cancelWaiting', code });
  const empty = await f.get(0, create());
  assert.equal(await f.run(0, cancel(empty.code)), null);
  const waiting = await f.get(0, create());
  await f.get(1, enter(waiting.code));
  await assert.rejects(f.run(0, cancel(waiting.code)), { status:409, code:'arena_started' });
  assert.equal((await f.get(0)).status, 'active');
  assert.equal((await f.get(1)).pairs[0].status, 'active');
});

test('Сервер учитывает время поступления ответа до ожидания очереди записи', async t => {
  const f = await setup(t);
  const duel = await f.start();
  f.step(44_999);
  const received = f.service.handle(player(0), answer(duel));
  f.step(2);
  const { room, serverNow } = await received;
  assert.equal(serverNow, 145_001);
  assert.equal(room?.pairs[0].submitted[0], true);
  const after = await f.get(1);
  assert.deepEqual(after.pairs[0].score, [1, 0]);
  assert.equal(after.pairs[0].round, 2);
});

test('Команды играют пять общих раундов, сервер суммирует очки в порядке 0+2 и 1+3', async t => {
  const f = await setup(t);
  const initial = await f.start(4, 'teams');
  assert.equal(initial.mode, 'teams');
  assert.equal(initial.pairs.length, 1);
  const [match] = initial.pairs;
  assert.equal(match.stage, 'teams');
  assert.equal(match.rounds, 5);
  assert.deepEqual(match.seats, [0, 1, 2, 3]);
  assertPublicTaskSafe(match.task!);
  for (const i of [1, 2, 3]) assert.deepEqual((await f.get(i)).pairs, initial.pairs);
  await assert.rejects(f.run(4, enter(initial.code)), { status: 409 });
  await assert.rejects(f.run(4, answer(initial)), { status: 404 });
  await assert.rejects(f.run(1, { ...answer(initial), team: 0 }), { status: 400 });
  const first = answer(initial);
  await Promise.all([f.get(0, first), f.get(0, first), f.get(1, answer(initial, false)), f.get(2, first)]);
  await assert.rejects(f.run(2, answer(initial, false)), { status: 409 });
  await f.restart();
  const last = await f.get(3);
  assert.deepEqual(last.pairs[0].submitted, [true, true, true, false]);
  assert.deepEqual(last.pairs[0].score, [0, 0]);
  assert.deepEqual(last.pairs[0].review, []);
  assert.doesNotMatch(JSON.stringify(last), /private-|"(secret|uid|seed|expected|correct|answer|selected|explanation|requestId)"/);
  f.step(3000);
  const second = await f.get(3, first);
  assert.deepEqual(second.pairs[0].score, [2, 1]);
  assert.deepEqual(second.pairs[0].seconds, [0, 3]);
  assert.deepEqual(second.pairs[0].submitted, [false, false, false, false]);
  const review = second.pairs[0].review[0];
  assert.deepEqual(review.correct, [true, false, true, true]);
  assert.equal(review.selected, review.expected);
  assert.notEqual((await f.get(1)).pairs[0].review[0].selected, review.expected);
  const seen = new Set([match.task!.definitionId]);
  for (let round = 2; round <= 5; round++) {
    const room = await f.get(0);
    assert.equal(room.pairs[0].round, round);
    seen.add(room.pairs[0].task!.definitionId);
    await Promise.all([0, 1, 2, 3].map(i => f.get(i, answer(room, i % 2 === 1))));
  }
  assert.equal(seen.size, 5);
  const end = await f.get(2);
  assert.equal(end.status, 'finished');
  assert.deepEqual(end.pairs[0].score, [2, 9]);
  assert.equal(end.winner, 1);
  assert.equal(end.pairs[0].winner, 1);
  assert.equal(end.pairs[0].task, null);
  await f.restart();
  assert.deepEqual(await f.get(2), end);
});

test('Уход одного участника сохраняет принятый ответ, уход обоих означает сдачу команды', async t => {
  const f = await setup(t);
  const initial = await f.start(4, 'teams');
  const { code } = initial;
  await f.get(2, answer(initial));
  assert.equal(await f.run(2, leave(code)), null);
  await assert.rejects(f.run(2, answer(initial)), { status: 404 });
  await assert.rejects(f.run(2, enter(code)), { status: 409 });
  await f.get(1, answer(initial));
  await f.get(0, answer(initial));
  // The last outstanding seat leaves. The remaining players need not wait out the timer.
  await f.run(3, leave(code));
  const second = await f.get(1);
  assert.equal(second.status, 'active');
  assert.deepEqual(second.pairs[0].score, [2, 1]);
  assert.deepEqual(second.pairs[0].review[0].correct, [true, true, true, null]);
  await f.round(0, 1);
  await f.restart();
  assert.equal((await f.get(0)).pairs[0].round, 3);
  await f.run(0, leave(code));
  const end = await f.get(1);
  assert.equal(end.status, 'finished');
  assert.equal(end.winner, 1);
  assert.equal(end.pairs[0].reason, 'forfeit');
  assert.equal(end.pairs[0].review.length, 2);
});

test('Команды после восстановления закрывают пропуски в исходный срок, при равенстве ничья', async t => {
  const f = await setup(t);
  const initial = await f.start(4, 'teams');
  f.step(44_999);
  await f.get(2, answer(initial));
  await f.get(3, answer(initial));
  f.step(1);
  await assert.rejects(f.run(0, answer(initial)), { status: 409 });
  const second = await f.get(0);
  assert.equal(second.pairs[0].deadline, initial.pairs[0].deadline! + 45_000);
  assert.deepEqual(second.pairs[0].review[0].correct, [null, null, true, true]);
  assert.equal(second.pairs[0].review[0].selected, null);
  f.step(4 * 45_000);
  await f.restart();
  const end = await f.get(3);
  assert.equal(end.status, 'finished');
  assert.equal(end.winner, null);
  assert.equal(end.pairs[0].reason, 'draw');
  assert.equal(end.pairs[0].review.length, 5);
  assert.deepEqual(end.pairs[0].score, [1, 1]);
});

test('Комплекты всех участников фиксируются при входе и сохраняются после перезапуска', async t => {
  const game = await setup(t);
  const host = player(0);
  const { room } = await game.service.handle(host, create('teams'));
  assert.ok(room);
  host.avatar.top = 'top.shirt';
  for (let i = 1; i < 4; i++) await game.get(i, enter(room.code));
  await game.restart();
  const seats = (await game.get(3)).players;
  assert.deepEqual(seats.map(seat => seat.avatar), seats.map((_, i) => player(i).avatar));
  assert.ok(seats.every(seat => !('uid' in seat)));
});
