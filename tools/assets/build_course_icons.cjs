// The approved RGBA originals are already on the 48 px grid. Keep every texel.
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { resolve, join } = require('node:path');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const source = resolve(__dirname, '../../assets/source/ui/course-r10');
const target = resolve(__dirname, '../../apps/web/public/assets/course-r10');
const { icons } = require(join(source, 'spritecook.json'));
assert.deepEqual(icons.map(icon => icon.name), ['post','thermometer','barometer','wind','lamp','certificate']);
const check = process.argv.includes('--check');
if (!check) mkdirSync(target, { recursive: true });
for (const {name, sha256} of icons) {
  const png = readFileSync(join(source, name+'.png'));
  assert.equal(createHash('sha256').update(png).digest('hex'), sha256);
  assert.equal(png.readUInt32BE(16), 48);
  assert.equal(png.readUInt32BE(20), 48);
  const file = join(target, name+'.png');
  if (!check) writeFileSync(file, png);
  assert.ok(png.equals(readFileSync(file)), name);
}
console.log('Course • six original 48 px icons OK');
