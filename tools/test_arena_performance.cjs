/** The actual stage director with a controllable clock. No fake match API. */
'use strict';
const assert = require('node:assert/strict');
const { load, Runner, Events } = require('./ui_test_harness.cjs');

function checkFootContact() {
  const { stepSheet } = load('apps/web/src/features/avatar/step.ts');
  const width = 560;
  const outfits = { width, pixels: new Uint8Array(width * 864 * 4) };
  const at = (col, x, y) => ((432 + y) * width + col * 112 + x) * 4;
  const colors = [[222, 0, 0, 255], [0, 222, 0, 255]];
  for (let col = 0; col < 5; col++) {
    outfits.pixels.set(colors[0], at(col, 35, 200));
    outfits.pixels.set(colors[1], at(col, 75, 200));
  }
  outfits.pixels.fill(31, 0, at(0, 0, 115));
  outfits.pixels.fill(17, at(0, 0, 216));
  const source = outfits.pixels.slice();
  for (const phase of [0, .5, 1]) assert.equal(stepSheet(outfits, phase), outfits);
  for (const phase of [.25, .75, .125, .625, .25]) {
    const { pixels } = stepSheet(outfits, phase);
    for (let col = 0; col < 5; col++) {
      const reach = phase === .125 ? 4 : Math.round(Math.sin(phase * Math.PI * 2) * 8);
      const near = at(col, 35 + reach, phase === .125 ? 196 : 200);
      const far = at(col, 75 - reach, phase === .625 ? 196 : 200);
      assert.deepEqual([...pixels.subarray(near, near + 4)], colors[0]);
      assert.deepEqual([...pixels.subarray(far, far + 4)], colors[1]);
    }
    assert.ok(pixels.subarray(0, at(0, 0, 115)).every(byte => byte === 31));
    assert.ok(pixels.subarray(at(0, 0, 216)).every(byte => byte === 17));
  }
  assert.deepEqual(outfits.pixels, source, 'Actors share the unchanged original sheet');
}

function checkArenaPerformance() {
  checkFootContact();
  const timers = new Map();
  const document = new Events();
  document.documentElement = { dataset: {} };
  const motion = new Events(), observers = new Set();
  motion.matches = true;
  const globals = {
    document, matchMedia: () => motion,
    MutationObserver: class {
      constructor(fn) { this.fn = fn; }
      observe() { observers.add(this.fn); }
      disconnect() { observers.delete(this.fn); }
    },
    window: {
      setTimeout(fn, ms) { timers.set(ms, fn); return ms; },
      clearTimeout(ms) { timers.delete(ms); },
    },
  };
  const { useArenaPerformance } = load('apps/web/src/features/arena/useArenaPerformance.ts', {}, globals);
  const { gesture, Contestant } = load('apps/web/src/features/arena/Contestants.tsx', {
    '../avatar/LiveHero': {}, './contestants.css': {},
  }, globals, '\nexports.gesture = gesture; exports.Contestant = Contestant;');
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

  // A right-side player stays mirrored even when the loaded image changes.
  // The browser, not a competing JS timeout, signals when a step has landed.
  const actor = new Runner(Contestant, { avatar: {}, seat: 1, index: 1, seated: false, cue: {} });
  const actorProps = () => actor.output.props;
  const hero = () => actorProps().children[0].props;
  function elapse(ms) {
    assert.ok(timers.has(ms), 'Missing pose timer ' + ms);
    const fn = timers.get(ms); timers.delete(ms); fn(); actor.render();
  }
  function finishStride(bubbled = false) {
    const target = {};
    actorProps().onAnimationEnd({ target, currentTarget: bubbled ? {} : target, animationName: 'arena-stride' });
    actor.render();
  }
  actor.strictRemount();
  assert.equal(actorProps()['data-mirror'], true);
  assert.equal(hero().direction, 'down');
  assert.equal(timers.size, 1);
  elapse(4250);
  assert.equal(hero().direction, 'right');
  elapse(160);
  assert.equal(hero().pose, 'walk');
  assert.equal(hero().phase, 9, 'Maintain blinking and breathing across the whole turn');
  assert.equal(hero().reverseStep, false);
  assert.equal(timers.size, 0);
  const clock = { animationName: 'arena-stride', currentTime: 280 };
  actorProps().ref.current = { getAnimations: () => [clock] };
  assert.equal(hero().stepClock(), 280);
  clock.currentTime = 1080;
  assert.equal(hero().stepClock(), 1000);
  finishStride(true);
  assert.equal(actorProps()['data-mark'], 'advance');
  actor.render({ pair: { ...pair, submitted: [false, true] } });
  assert.equal(hero().pose, 'submit');
  assert.equal(actorProps()['data-mark'], 'advance', 'Submission holds the travelling actor in place');
  actor.render({ pair });
  finishStride();
  elapse(180);
  assert.equal(hero().direction, 'down');
  elapse(3970); elapse(160);
  assert.equal(hero().direction, 'right');
  assert.equal(hero().reverseStep, true);
  assert.equal(actorProps()['data-mirror'], true);
  finishStride(); elapse(180);
  for (const setting of ['lowPower', 'reducedMotion']) {
    document.documentElement.dataset[setting] = 'true';
    observers.forEach(fn => fn()); actor.render();
    assert.equal(timers.size, 0);
    document.documentElement.dataset[setting] = 'false';
    observers.forEach(fn => fn()); actor.render();
    assert.equal(timers.size, 1);
  }
  elapse(4250); elapse(160);
  document.hidden = true; document.emit('visibilitychange'); actor.render();
  assert.equal(actorProps()['data-mark'], 'home');
  assert.equal(timers.size, 0);
  document.hidden = false; document.emit('visibilitychange'); actor.render();
  assert.equal(timers.size, 1);
  motion.matches = false; motion.emit('change'); actor.render();
  assert.equal(timers.size, 0);
  motion.matches = true; motion.emit('change'); actor.render();
  actor.render({ seated: true });
  assert.equal(hero().direction, 'left');
  assert.equal(actorProps()['data-mirror'], false);
  assert.equal(document.count() + motion.count() + timers.size + observers.size, 0);
  actor.unmount();
  assert.equal(actor.lateWrites, 0);

}
if (require.main === module) { checkArenaPerformance(); console.log('PASS: arena reaction and transition lifecycle'); }
module.exports = { checkArenaPerformance };
