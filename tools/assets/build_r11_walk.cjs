'use strict';

// Station courtyard. One cel for each travelled texel. The torso and held
// items are cut from the editable idle cel so starting a walk never swaps
// the person's face, palette or proportions. No scaling or interpolation.
const assert = require('node:assert/strict');
const { readActor, recolor, png, version, save, saveSheet } = require('./r11_actor_io.cjs');
const step = require('../../assets/source/characters/station-r11/walk/stride.json');
const { drawPose } = require('../../assets/source/characters/station-r11/rest/poses.cjs');
const { actors } = require('../../' + step.source);
const [width, height] = step.frame;
const [pivot, floor] = step.pivot;
const count = step.cycleDistancePx;
const halfway = count / 2;
const stride = width * 4;

const lerp = (a, b, t) => Math.round(a + (b - a) * t);

function paintPose(name, idle, frame) {
  const suit = step.costumes[name];
  const down = step.weight[frame % halfway];
  const swing = step.sleeveSwing[frame];
  const field = name === 'field-worker';
  const data = Buffer.alloc(height * stride);
  const put = (x, y, color, size = 1) => {
    assert(Number.isInteger(x) && x >= 0 && x + size <= width && y >= 0 && y < height);
    for (let i = 0; i < size; i++) data.write(color + 'ff', (y * width + x + i) * 4, 4, 'hex');
  };

  function leg(near) {
    // A stance foot exactly cancels travel, including on a mirrored return.
    // The other foot lifts first at the heel and clears the ground at the toe.
    const phase = (frame + (near ? 0 : halfway)) % count;
    const [x, y] = phase < halfway ? [step.supportX[phase], floor - 1] : step.swingSole[phase - halfway];
    const hip = suit.hip + (near ? -1 : 2);
    const start = suit.hem - 1 + down;
    const ankle = y - suit.bootHeight + 1;
    const kneeY = Math.min(ankle - 4, Math.round((start + y) / 2));
    const kneeX = Math.round((suit.hip + x) / 2) + step.kneeLead[phase];
    const { ink, shade, cloth, boot, leather } = suit;
    for (let row = start; row <= ankle; row++) {
      const center = row < kneeY ? lerp(hip, kneeX, (row - start) / (kneeY - start))
        : lerp(kneeX, x, (row - kneeY) / (ankle - kneeY));
      const thick = field || row < kneeY - 1;
      const w = row < start + 3 ? 6 : thick ? 5 : 4;
      put(center - 2, row, ink, w);
      put(center - 1, row, shade, w - 2);
      if (near && row !== kneeY && row !== ankle - 1) put(center - 1, row, cloth, row < kneeY ? 3 : 2);
      if (!near && row < kneeY) put(center, row, cloth);
    }
    // Boot shaft, heel, welt and toe. The toe rocks down over two poses.
    const heelUp = phase >= 8 && phase <= 11 ? 1 : 0;
    const toeUp = phase === 0 || phase >= 15 ? 1 : 0;
    const lit = near ? leather : boot;
    for (let row = ankle; row < y - heelUp; row++) {
      put(x - 2, row, ink, 4);
      put(x - 1, row, lit, 2);
    }
    put(x - 2, y - heelUp, ink, 3);
    put(x - 1, y - 2, boot, 3);
    put(x, y - 1 - toeUp, lit, 3);
    const roll = phase === 7;
    put(x + 1, y - toeUp, ink, roll ? 2 : 3);
    if (!roll) put(x + 3, y - 1 - toeUp, ink);
    if (!toeUp) put(x + 2, y - 2, leather);
    put(x - 1, y - 1 - heelUp, leather);
    if (heelUp) put(x, y, ink);
    if (phase === 11) put(x + 2, y - 3, ink);
  }

  function arm(near) {
    // Free sleeves swing opposite the same-side leg, bending from the elbow.
    const shoulder = near ? suit.hip - (field ? 5 : 4) : suit.hip + (field ? 6 : 5);
    const shoulderY = suit.sleeveY - 1 + down;
    const amplitude = near ? swing : -swing;
    const elbow = near ? shoulder - 1 + Math.round(amplitude * .38) : shoulder + Math.round(amplitude * .34);
    const wrist = shoulder + amplitude + (near ? 1 : 0);
    const wristY = 26 + down - (Math.abs(amplitude) === 4 ? 1 : 0);
    const elbowY = shoulderY + 6;
    for (let y = shoulderY; y <= wristY; y++) {
      const center = y < elbowY ? lerp(shoulder, elbow, (y - shoulderY) / 6)
        : lerp(elbow, wrist, (y - elbowY) / (wristY - elbowY));
      put(center - 2, y, suit.ink, field ? 6 : 5);
      put(center - 1, y, near ? suit.sleeve : suit.fold, 3);
      if (near) put(center + 1, y, suit.fold, field ? 2 : 1);
      if (y === elbowY || y === wristY - 1) put(center - 1, y, suit.fold, 2);
      if (y === wristY) put(center - 1, y, suit.cuff, 3);
    }
    put(wrist - 1, wristY + 1, suit.handDark, 3);
    put(wrist, wristY + 1, suit.hand, 2);
    put(wrist - 1, wristY + 2, suit.handDark, 3);
    put(wrist, wristY + 3, suit.ink, 2);
  }

  function torso() {
    for (let y = 0; y <= suit.hem; y++) {
      for (let x = 0; x < width; x++) {
        const from = (y * width + x) * 4;
        if (!idle[from + 3]) continue;
        if (field && y >= suit.sleeveY && (x < 9 || x > 22)) continue;
        if (name === 'shift-worker' && y >= suit.sleeveY && (x < 10 || x > 21)) continue;
        // The fingers and the notebook/chart move as a single cutout.
        const held = suit.holds && y >= 15 && y <= 23;
        const shift = held ? Math.round(swing / 5) : 0;
        const dest = ((y + down) * width + x + shift) * 4;
        idle.copy(data, dest, from, from + 4);
      }
    }
  }

  leg(false);
  leg(true);
  if (!suit.holds) {
    arm(false);
    torso();
    if (field) {
      // The field coat keeps its cross-body bag when the hand passes in front.
      const left = 7 + (swing < -1 ? -1 : 0);
      for (let y = 23; y <= 28; y++) {
        put(left, y + down, suit.ink, 7);
        if (y < 28) put(left + 1, y + down, suit.fold, 5);
      }
      put(left + 1, 24 + down, suit.sleeve, 5);
      put(left + 3, 25 + down, 'c7b7a6');
    }
    arm(true);
  }
  recolor(name, data, down);
  // Preserve all painted facial details, coat patches and held items from rest.
  if (suit.holds) torso();
  else idle.copy(data, down * stride, 0, (suit.sleeveY - 1) * stride);
  return data;
}

function exportWalk(actor, check) {
  const { name } = actor;
  const source = readActor(actor);
  assert.deepEqual([source.width, source.height], step.frame);
  assert.deepEqual(actor.pivot, [pivot / width, floor / height]);
  const costume = recolor(name, Buffer.from(source.frames[source.tags.idle[0]]));
  const idle = drawPose(name, costume, 'idle', [step.durationMs]);
  const sheet = Buffer.alloc(count * stride * height);
  const palette = new Set();
  for (let i = 0; i < count; i++) {
    const frame = paintPose(name, idle, i);
    const contactX = pivot + 4 - (i % halfway);
    assert.equal(frame[((floor - 1) * width + contactX) * 4 + 3], 255, name + ' slipped at ' + i);
    assert(frame.subarray(floor * stride).every(byte => byte === 0));
    for (let y = 0; y < height; y++) {
      frame.copy(sheet, (y * count + i) * stride, y * stride, (y + 1) * stride);
    }
    for (let k = 0; k < frame.length; k += 4) {
      if (frame[k + 3]) {
        assert.equal(frame[k + 3], 255);
        palette.add(frame.readUInt32BE(k));
      }
    }
  }
  assert(palette.size <= 40, name + ' exceeds the station palette');
  const file = name + '-walk.png';
  const output = png(width * count, height, sheet);
  const publicUrl = '/hub/characters/r11/' + file;
  saveSheet(file, output, check);
  console.log(name, count, 'poses,', palette.size, 'colors,', output.length, 'bytes');
  return {
    assetId: 'character.r11.' + name + '.walk',
    url: publicUrl + '?v=' + version(width * count, height, sheet),
    frameWidth: width, frameHeight: height, frameCount: count,
    durationsMs: Array(count).fill(step.durationMs), facing: step.facing,
  };
}

const check = process.argv.includes('--check');
const clips = {};
for (const name of Object.keys(step.costumes)) {
  const actor = actors.find(entry => entry.name === name);
  clips[actor.id + '.walk'] = exportWalk(actor, check);
}
save('packages/world-engine/src/assets/characters/r11-walk.json',
  JSON.stringify({cycleDistancePx: count, clips}, null, 2) + '\n', check);
