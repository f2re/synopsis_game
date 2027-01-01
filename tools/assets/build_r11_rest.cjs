#!/usr/bin/env node
'use strict';

// Station courtyard • regenerate from editable Aseprite costumes and the R11
// exposure sheet. Static/reduced-motion clients use the first neutral frame.
const assert = require('node:assert/strict');
const { readActor, png, version, save, saveSheet, recolor } = require('./r11_actor_io.cjs');
const catalog = require('../../assets/manifests/characters.r01.json');
const beats = require('../../assets/source/characters/station-r11/rest/beats.cjs');
const { drawPose, veraCostume } = require('../../assets/source/characters/station-r11/rest/poses.cjs');

const check = process.argv.includes('--check');
const width = 32, height = 48, heel = 46;
const clips = {};
const runtime = 'packages/world-engine/src/assets/characters/r11-rest.json';

function costumeFor(actor) {
  const source = readActor(actor);
  const idle = source.frames[source.tags.idle[0]];
  assert.equal(source.width, actor.name === 'vera' ? 40 : width);
  assert.equal(source.height, height);
  assert.deepEqual(actor.pivot, [.5, heel / height]);
  if (actor.name !== 'vera') return recolor(actor.name, Buffer.from(idle));
  // Vera's old pointing gesture needed four extra blank columns on each side.
  // Her neutral .aseprite cel is narrow enough for the shared R11 frame box.
  const cropped = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const first = y * source.width * 4;
    const start = first + 16, stop = start + width * 4;
    assert(!idle.subarray(first, start).some(Boolean) && !idle.subarray(stop, stop + 16).some(Boolean));
    idle.copy(cropped, y * width * 4, start, stop);
  }
  return veraCostume(cropped);
}

// Plant both shoes independently and catch broken joints, stray specks and
// a one-pixel bridge between boots. Four-neighbour links exclude corner contact.
function checkSilhouette(ink, label) {
  const soles = Array.from({ length: width }, (_, x) => ink.has((heel - 1) * width + x));
  const footprints = soles.filter((filled, i) => filled && !soles[i - 1]);
  assert.equal(footprints.length, 2, label + ': two separate footprints');
  const work = [ink.values().next().value];
  while (work.length) {
    const p = work.pop();
    if (ink.delete(p)) work.push(p - width, p + width, p - 1, p + 1);
  }
  assert.equal(ink.size, 0, label + ': detached detail');
}

function exportClip(actor, action, timeline, costume) {
  const { name, id } = actor;
  const filename = name + '-' + action + '.png';
  const durationsMs = timeline.map(([ms]) => ms);
  const frameCount = timeline.length, stride = width * frameCount * 4;
  const data = Buffer.alloc(stride * height);
  const colors = new Set();
  const neutral = drawPose(name, costume, 'idle', beats[name].idle[0]);
  assert(frameCount <= 64 && durationsMs.every(ms => Number.isInteger(ms) && ms >= 60));
  const duration = times => times.reduce((a, b) => a + b, 0);
  assert.equal(duration(durationsMs), action === 'talk' ? 1050 : name === 'observer' ? 5000 : name === 'vera' ? 6000 : 4250);
  if (action === 'idle' && name === 'observer') assert.equal(duration(durationsMs.slice(0, 12)), 2500);
  if (action === 'idle' && actor.role === 'crowd') assert.equal(duration(durationsMs.slice(0, 5)), 750);
  for (const [i, beat] of timeline.entries()) {
    const frame = drawPose(name, costume, action, beat);
    const label = filename + ' cel ' + i;
    const ink = new Set();
    if (i === 0 || (action === 'talk' && i === frameCount - 1) || (name === 'observer' && i === 12)) {
      assert(neutral.equals(frame), label + ': handoff must be neutral');
    }
    const lower = y => y * width * 4;
    assert(frame.subarray(lower(33)).equals(neutral.subarray(lower(33))), label + ': feet moved');
    assert(!frame.subarray(lower(heel)).some(Boolean) && frame.subarray(lower(heel - 1), lower(heel)).some(Boolean), label + ': sole line');
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const color = frame.readUInt32BE(lower(y) + x * 4);
        if (color === 0) continue;
        assert.equal(color & 255, 255, label + ': partial coverage');
        assert(y > 0 && x > 0 && x < width - 1, label + ': clipped silhouette');
        ink.add(y * width + x);
        colors.add(color);
      }
      frame.copy(data, y * stride + i * width * 4, lower(y), lower(y + 1));
    }
    checkSilhouette(ink, label);
  }
  console.log(filename, frameCount + ' frames, ' + colors.size + ' colours');
  assert(colors.size <= 32);
  const sheet = png(width * frameCount, height, data);
  saveSheet(filename, sheet, check);
  clips[id + '.' + action] = {
    assetId: 'character.r11.' + name + '.' + action,
    url: '/hub/characters/r11/' + filename + '?v=' + version(width * frameCount, height, data),
    frameWidth: width,
    frameHeight: height,
    frameCount,
    durationsMs,
  };
}

for (const [name, states] of Object.entries(beats)) {
  const actor = catalog.actors.find(item => item.name === name);
  const costume = costumeFor(actor);
  for (const [action, timeline] of Object.entries(states)) exportClip(actor, action, timeline, costume);
}
save(runtime, JSON.stringify({ clips }, null, 2) + '\n', check);
