import assert from 'node:assert/strict';
import test from 'node:test';
import { ArenaPractice, loadObservations } from './practice.js';

const bank = loadObservations('../../content');

test('Arena practice isolates users and modes, hides the result and settles a timeout once', () => {
  const service = new ArenaPractice(bank);
  const start = service.snapshot('a', 'duel', { type: 'start' }, 0)!;
  assert.equal(service.snapshot('b', 'duel'), null);
  assert.equal(service.snapshot('a', 'tournament'), null);
  assert.equal(start.result, undefined);
  assert.equal('target' in start || 'botPoints' in start, false);
  assert.equal(service.snapshot('a', 'duel', { type: 'start' }, 4000)?.remaining, 21000);
  const late = { type: 'pick', id: start.stations[0].id, revision: start.revision };
  const ended = service.snapshot('a', 'duel', late, 25000)!;
  assert.equal(ended.result?.pick, null);
  assert.equal(ended.history.length, 1);
  assert.deepEqual(service.snapshot('a', 'duel', late, 25001), ended);
});

test('Tournament advances with a winning semi-final, resets the score and accepts one answer per round', () => {
  const service = new ArenaPractice(bank);
  let view = service.snapshot('a', 'tournament', { type: 'start' }, 0)!;
  for (let i = 0; i < 10; i++) {
    assert.equal(view.stage, i < 5 ? 'semi' : 'final');
    assert.equal(view.score, 125 * (i % 5));
    assert.equal(view.stations.length, 6);
    const read = view.question.endsWith('Td') ? (o: typeof bank[number]) => o.t - o.td
      : view.question.endsWith('воздуха') ? (o: typeof bank[number]) => o.t
      : view.question.endsWith('росы') ? (o: typeof bank[number]) => o.td : (o: typeof bank[number]) => o.p;
    const values = view.stations.map(read);
    const best = view.question.includes('минимум') ? Math.min(...values) : Math.max(...values);
    const answer = { type: 'pick', revision: view.revision, id: view.stations[values.indexOf(best)].id };
    view = service.snapshot('a', 'tournament', answer, 0)!;
    assert.equal(view.result?.points, 125);
    assert.deepEqual(service.snapshot('a', 'tournament', answer, 0), view);
    assert.equal(view.finished, i === 9);
    view = service.snapshot('a', 'tournament', { type: 'next', revision: view.revision }, 0)!;
  }
  assert.equal(view.qualifier?.[0], 625);
  assert.equal(view.score, 625);
});
