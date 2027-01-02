/* Real fitting and animation handlers with deferred sprite loads and a fake clock. */
'use strict';
const assert = require('node:assert/strict');
const { load, Runner, Events, deferred, flush, nodes, text } = require('./ui_test_harness.cjs');
const { DEFAULT_MODULAR_AVATAR: avatar } = load('packages/world-engine/src/runtime/modularAvatarManifest.ts');
const draws = [], loads = [], timers = new Set(), observers = new Set();
const media = new Events(), document = new Events();
document.documentElement = { dataset: {} };
let now = 0;
const globals = {
  matchMedia: () => media, document, performance: { now: () => now },
  window: {
    setTimeout(fn, ms) { assert.equal(ms, 1000 / 24); timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  },
  MutationObserver: class {
    constructor(fn) { this.fn = fn; }
    observe() { observers.add(this.fn); }
    disconnect() { observers.delete(this.fn); }
  },
};
const { sampleMotion } = load('apps/web/src/features/avatar/heroMotion.ts');
const art = {
  './heroMotion': { sampleMotion },
  './step': { stepSheet: sheet => sheet },
  './heroArt': {
    loadHero(profile, direction, seated) {
      const pending = deferred();
      loads.push({ ...pending, profile, direction, seated });
      return pending.promise;
    },
  },
  '../../../../../assets/source/characters/hero-r16/paintHero.mjs': {
    heroRevision: 'test-revision',
    typingFrame: tick => Number(tick === 4),
    paintHero(sheets, profile, direction, pose, tick, seated, motion) {
      draws.push({ sheets, profile, direction, pose, tick, seated, motion });
      return new Uint8ClampedArray([sheets.id, 0, 0, 255]);
    },
  },
};
const { LiveHero } = load('apps/web/src/features/avatar/LiveHero.tsx', art, globals);
const { AvatarPreview } = load('apps/web/src/features/avatar/AvatarPreview.tsx', { ...art, './LiveHero': { LiveHero } });
const wrapper = new Runner(AvatarPreview, { avatar, onRigLoaded: revision => assert.equal(revision, 'test-revision') });
assert.equal(wrapper.output.type, LiveHero);
const runner = new Runner(LiveHero, wrapper.output.props, { effects: false });
const canvasProps = () => nodes(runner.output).find(node => node.type === 'canvas').props;
const ctx = {
  createImageData(width, height) { return { width, height, data: new Uint8ClampedArray(width * height * 4) }; },
  putImageData(frame, x, y) { this.last = [frame.data[0], frame.width, frame.height, x, y]; },
  clearRect() { this.last = null; },
};
const canvas = { dataset: {}, getContext: () => ctx };
canvasProps().ref.current = canvas;
runner.runEffects = true;
function clean() {
  assert.equal(timers.size + media.count() + document.count() + observers.size, 0);
}
async function ready() {
  const load = loads.at(-1);
  const sheets = { id: loads.length };
  load.resolve(sheets);
  await flush(runner);
  assert.equal(canvas.dataset.artReady, 'true');
  assert.equal(draws.at(-1).sheets, sheets);
  assert.equal(ctx.last[0], sheets.id);
}

(async () => {
  runner.render();
  assert.equal(canvas.dataset.artReady, 'false');
  assert.equal(draws.length + timers.size, 0);
  await ready();
  runner.render({ avatar: { ...avatar } });
  assert.equal(loads.length, 1);
  assert.equal(draws.length, 1);
  assert.equal(canvasProps().style.left, 'calc(50% - 112px)');
  assert.equal(canvasProps().style.top, 'calc(var(--fitting-rug-y) - 280px)');
  assert.equal(timers.size, 1);

  const changed = { ...avatar, characterId: 'varya', top: 'top.hoodie' };
  for (const direction of ['up', 'left', 'right', 'down']) {
    runner.render({ avatar: changed, direction });
    assert.equal(timers.size, 0);
    assert.equal(loads.at(-1).direction, direction);
    assert.equal(loads.at(-1).profile, changed);
    await ready();
    assert.equal(draws.at(-1).direction, direction);
    assert.equal(draws.at(-1).profile, changed);
    assert.equal(draws.at(-1).tick, 0);
  }
  assert.equal(draws.length, 5);

  // Neither a late success nor a late error may touch the current character.
  runner.render({ avatar });
  const oldSuccess = loads.at(-1);
  runner.render({ avatar: changed });
  const oldFailure = loads.at(-1);
  runner.render({ avatar: { ...changed, characterId: 'lera' } });
  await ready();
  const confirmed = ctx.last;
  oldSuccess.resolve({ id: 100 });
  oldFailure.reject(new Error('Obsolete image'));
  await flush(runner);
  assert.equal(ctx.last, confirmed);
  assert.equal(draws.length, 6);
  assert.equal(timers.size, 1);
  assert.equal(text(runner.output).trim(), '');

  runner.render({ direction: 'up' });
  loads.at(-1).reject(new Error('Image unavailable'));
  await flush(runner);
  assert.equal(ctx.last, null);
  assert.match(text(runner.output), /Не удалось загрузить/);
  runner.render({ direction: 'down' });
  await ready();
  assert.equal(text(runner.output).trim(), '');

  runner.render({ fitting: false, pose: 'walk' });
  const firstMount = loads.at(-1);
  runner.strictRemount();
  firstMount.resolve({ id: 101 });
  await flush(runner);
  assert.equal(canvas.dataset.artReady, 'false');
  assert.equal(timers.size, 0);
  await ready();
  assert.equal(timers.size, 1);
  assert.equal(observers.size, 1);
  now += 125;
  [...timers][0]();
  assert.equal(draws.at(-1).pose, 'walk');
  assert.equal(draws.at(-1).tick, 1);
  media.matches = true; media.emit('change');
  assert.equal(timers.size, 0);
  assert.equal(draws.at(-1).tick, 0);
  media.matches = false; media.emit('change');
  assert.equal(timers.size, 1);
  document.hidden = true; document.emit('visibilitychange');
  assert.equal(timers.size, 0);
  document.hidden = false; document.emit('visibilitychange');
  assert.equal(timers.size, 1);
  for (const setting of ['lowPower', 'reducedMotion']) {
    document.documentElement.dataset[setting] = 'true';
    observers.forEach(draw => draw());
    assert.equal(timers.size, 0);
    document.documentElement.dataset[setting] = 'false';
    observers.forEach(draw => draw());
    assert.equal(timers.size, 1);
  }

  runner.render({ portrait: true, pose: 'idle' });
  await ready();
  assert.deepEqual(ctx.last.slice(1), [224, 288, -56, -1]);
  clean();
  runner.render({ portrait: false, seated: true, pose: 'think' });
  assert.equal(loads.at(-1).seated, true);
  await ready();
  assert.deepEqual(ctx.last.slice(1), [224, 192, 0, 0]);
  runner.render({ pose: 'idle' });
  await ready();
  assert.equal(draws.at(-1).motion.deskFrame, 3, 'Starts at the previous chin rest');
  const resting = draws.length;
  now += 500;
  [...timers][0]();
  assert.equal(draws.length, resting + 1, 'Keyboard movement refreshes without a blink');
  assert.equal(draws.at(-1).tick, 4);
  assert.equal(draws.at(-1).motion.deskFrame, 1);
  assert.equal(draws.at(-1).motion.seatX, 7);
  media.matches = true; media.emit('change');
  assert.equal(draws.at(-1).tick, 0);
  assert.equal(timers.size, 0);
  const lastFrame = ctx.last;
  runner.render({ pose: 'win' });
  runner.unmount(); wrapper.unmount();
  loads.at(-1).resolve({ id: 102 });
  await flush(runner);
  assert.equal(ctx.last, lastFrame);
  assert.equal(runner.lateWrites, 0);
  clean();
  console.log('PASS: async fitting, four directions, stale loads, error recovery, remount, live clock, visibility, motion settings, portraits, seated view and cleanup');
})().catch(error => { console.error(error); process.exitCode = 1; });

// Interrupt every desk action with every other action. Keep the exact last
// rendered head and hands at the cut, then settle even on a delayed timer.
const poses = { idle: 0, submit: 2, think: 3, lose: 3, ready: 4, win: 5 };
for (const initial of Object.keys(poses)) {
  const previous = sampleMotion(initial, true, 710, 710, 0);
  for (const [pose, target] of Object.entries(poses)) {
    const start = sampleMotion(pose, true, 710, 0, 0, previous);
    for (const key of ['headX','headY','seatX','seatY','expression','deskFrame']) {
      assert.equal(start[key], previous[key], initial + ' to ' + pose + ' ' + key);
    }
    let prior = start;
    for (let ms = 40; ms <= 520; ms += 40) {
      const current = sampleMotion(pose, true, 710 + ms, ms, 0, previous);
      assert(Math.abs(current.seatX - prior.seatX) <= 2);
      assert(Math.abs(current.headY - prior.headY) <= 2);
      prior = current;
    }
    assert.equal(prior.deskFrame, target);
    assert.equal(prior.expression, sampleMotion(pose, true, 1230, 520, 0).expression);
  }
}
const lids = [2600, 2640, 2680, 2740, 2790].map(t => sampleMotion('idle', true, t, t, 0).blink);
assert(lids[0] === 0 && lids[1] > 0 && lids[1] < 1 && lids[2] === 1 && lids[3] > 0 && lids[3] < 1 && lids[4] === 0);
