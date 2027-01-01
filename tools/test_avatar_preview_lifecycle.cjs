/* The fitting now draws synchronously. Only the live match needs a clock. */
'use strict';
const assert = require('node:assert/strict');
const { load, Runner, Events } = require('./ui_test_harness.cjs');
const { DEFAULT_MODULAR_AVATAR: avatar } = load('packages/world-engine/src/runtime/modularAvatarManifest.ts');
const draws = [], timers = new Set();
const media = new Events(), document = new Events();
document.documentElement = { dataset: {} };
let observers = 0;
const globals = {
  matchMedia: () => media, document, performance: { now: () => 0 },
  window: {
    setTimeout(fn, ms) { assert.equal(ms, 125); timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  },
  MutationObserver: class { observe() { observers++; } disconnect() { observers--; } },
};
const art = { '../../../../../assets/source/characters/hero-r15/paintHero.mjs': {
  heroRevision: 'test-revision', paintHero(ctx, profile, direction, pose, tick) { draws.push({ profile, direction, pose, tick }); },
} };
const { LiveHero } = load('apps/web/src/features/avatar/LiveHero.tsx', art, globals);
const { AvatarPreview } = load('apps/web/src/features/avatar/AvatarPreview.tsx', { ...art, './LiveHero': { LiveHero } });
const wrapper = new Runner(AvatarPreview, { avatar, onRigLoaded: revision => assert.equal(revision, 'test-revision') });
assert.equal(wrapper.output.type, LiveHero);
const runner = new Runner(LiveHero, wrapper.output.props, { effects: false });
runner.hooks[0].value.current = { getContext: () => ({ canvas: {}, clearRect() {}, save() {}, restore() {}, translate() {}, scale() {} }) };
runner.runEffects = true;
runner.render();
runner.render({ avatar: { ...avatar } });
assert.equal(draws.length, 1);
assert.equal(runner.output.props.style.left, 'calc(50% - 112px)');
assert.equal(runner.output.props.style.top, 'calc(var(--fitting-rug-y) - 280px)');
const changed = { ...avatar, top: 'top.hoodie' };
for (const direction of ['up', 'left', 'right', 'down']) {
  runner.render({ avatar: changed, direction });
  assert.deepEqual(draws.at(-1), { profile: changed, direction, pose: 'idle', tick: 0 });
}
assert.equal(draws.length, 5);
function clean() { assert.equal(timers.size + media.count() + document.count() + observers, 0); }
clean();
runner.render({ fitting: false, pose: 'walk' });
runner.strictRemount();
assert.equal(timers.size, 1);
assert.equal(observers, 1);
assert.equal(draws.at(-1).pose, 'walk');
media.matches = true; media.emit('change');
assert.equal(timers.size, 0);
media.matches = false; media.emit('change');
assert.equal(timers.size, 1);
document.hidden = true; document.emit('visibilitychange');
assert.equal(timers.size, 0);
document.hidden = false; document.emit('visibilitychange');
assert.equal(timers.size, 1);
runner.unmount(); wrapper.unmount(); clean();
console.log('PASS: static fitting, four directions, live clock, hidden tab, reduced motion and cleanup');
