import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FrontPractice } from './frontPractice.js';

test('front practice: ownership, immutable answers, idempotent transitions and review', () => {
  const game = new FrontPractice();
  const start = { action:'start' };
  assert.equal(game.handle('a'),null);
  const first = game.handle('a',start)!;
  assert.deepEqual(game.handle('a',start),first);
  game.handle('b',start);
  assert.deepEqual(first.order.slice().sort(),[0,1,2,3]);
  for (let i=0; i<4; ++i) {
    const active = game.handle('a')!;
    const {instanceId, mode, marker, question} = active.task!;
    assert.equal(mode,i%2 ? 'locate' : 'name');
    assert.equal(active.history.length,i);
    assert.ok(!('expected' in active.task!));
    const kind = active.names.findIndex(name => question.endsWith(name.toLowerCase()));
    const expected = mode === 'name' ? active.order[marker!] : active.order.indexOf(kind);
    assert.ok(expected >= 0);
    const choice = i ? expected : (expected+1)%4;
    const answer = { action:'answer', instanceId, choice };
    const next = { action:'next', instanceId };
    assert.throws(() => game.handle('b',answer));
    assert.throws(() => game.handle('a', next));
    for (const invalid of [-1, 4, 0.3, '0', false, undefined]) assert.throws(() => game.handle('a',{...answer,choice:invalid}));
    const reviewed = game.handle('a',answer)!;
    assert.deepEqual(game.handle('a',answer),reviewed);
    assert.deepEqual(game.handle('a'),reviewed);
    assert.throws(() => game.handle('a',{...answer,choice:(choice+1)%4}));
    assert.equal(reviewed.history[i].expected,expected);
    assert.equal(reviewed.history[i].correct, i>0);
    const advanced = game.handle('a',next);
    assert.deepEqual(game.handle('a',next),advanced);
    assert.deepEqual(game.handle('a',answer),advanced);
  }
  const done = game.handle('a')!;
  assert.equal(done.task,null);
  assert.equal(new Set(done.history.map(x => x.marker)).size,4);
  assert.deepEqual(game.handle('b')?.history,[]);
  assert.notEqual(game.handle('a',start)?.task?.instanceId,first.task?.instanceId);
  assert.throws(() => game.handle('a',{ action:'next',instanceId:first.task?.instanceId }));
});
