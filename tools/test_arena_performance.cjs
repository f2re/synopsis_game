/** The actual stage director with a controllable clock. No fake match API. */
'use strict';
const assert = require('node:assert/strict');
const { load, Runner, Events } = require('./ui_test_harness.cjs');

function checkArenaPerformance() {
  const timers = new Map();
  const document = new Events();
  document.documentElement = { dataset: {} };
  const globals = {
    document, matchMedia: () => ({ matches: true }),
    window: {
      setTimeout(fn, ms) { timers.set(ms, fn); return ms; },
      clearTimeout(ms) { timers.delete(ms); },
    },
  };
  const { useArenaPerformance } = load('apps/web/src/features/arena/useArenaPerformance.ts', {}, globals);
  const { gesture } = load('apps/web/src/features/arena/Contestants.tsx', {
    '../avatar/LiveHero': {}, './contestants.css': {},
  }, globals, '\nexports.gesture = gesture;');
  const room = { code: 'ABC123', status: 'active', players: [{}, {}, {}, {}] };
  const pair = { stage: 'teams', seats: [0, 1, 2, 3], status: 'active', submitted: [], review: [], round: 1 };
  const runner = new Runner(props => useArenaPerformance(props.room, props.pair, props.offline), { room, pair });
  const poses = () => runner.props.pair.seats.map((_, i) => gesture(runner.props.pair, i, runner.output));
  const advance = ms => {
    const fn = timers.get(ms);
    timers.delete(ms);
    fn(); runner.render();
  };
  runner.strictRemount();
  assert.equal(document.count(), 1);
  assert.equal(timers.size, 0);
  runner.render({ pair: { ...pair, submitted: [true] } });
  assert.deepEqual(poses(), ['submit', 'idle', 'idle', 'idle']);
  const next = { ...pair, round: 2, review: [{ instanceId: 'one', correct: [true, false, null, true] }] };
  runner.render({ pair: next });
  assert.equal(runner.output.transfer, 'out');
  assert.deepEqual(poses(), ['ready', 'think', 'submit', 'ready']);
  advance(580);
  runner.render({ pair: structuredClone(next) });
  assert.equal(runner.output.transfer, 'in', 'Repeated snapshot cannot restart a handover');
  advance(1040);
  runner.render({ pair: structuredClone(next) });
  assert.equal(runner.output.reaction, undefined);
  runner.render({ offline: true });
  const after = { ...next, round: 3, review: [...next.review, { instanceId: 'two', correct: [true, true, true, true] }] };
  runner.render({ offline: false, pair: after });
  assert.equal(timers.size, 0, 'Reconnect is a baseline, not a replay');
  document.hidden = true; document.emit('visibilitychange');
  document.hidden = false; document.emit('visibilitychange');
  const fourth = { ...after, round: 4, review: [...after.review, { instanceId: 'three', correct: [] }] };
  runner.render({ pair: fourth });
  assert.equal(timers.size, 0, 'Restore does not play old feedback');
  const complete = { ...fourth, status: 'finished', winner: 1, reason: 'score' };
  runner.render({ room: { ...room, status: 'finished', winner: 1 }, pair: complete });
  assert.deepEqual(poses(), ['lose', 'win', 'lose', 'win']);
  assert.equal(runner.output.finale, true);
  advance(1400);
  assert.deepEqual(poses(), ['idle', 'idle', 'idle', 'idle']);
  runner.render({ pair: structuredClone(complete) });
  assert.equal(runner.output.reaction, undefined);
  const final = { ...pair, stage: 'final', seats: [1, 3] };
  runner.render({ pair: final });
  runner.render({ pair: { ...final, status: 'finished', reason: 'score', winner: 1 } });
  assert.deepEqual(poses(), ['win', 'lose'], 'Cup winner is a room seat, not a local index');
  runner.unmount();
  assert.equal(document.count() + timers.size, 0);
}
if (require.main === module) { checkArenaPerformance(); console.log('PASS: arena reaction and transition lifecycle'); }
module.exports = { checkArenaPerformance };
