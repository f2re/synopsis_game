'use strict';

// R11 shares the R02 project-owned, single-layer Aseprite costumes between
// walking and stationary actions. Read the editable source, never a build PNG.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { deflateSync, inflateSync } = require('node:zlib');
const root = path.resolve(__dirname, '../..');
const hash = data => createHash('sha256').update(data).digest('hex');

function readActor(actor) {
  const file = fs.readFileSync(path.join(root, actor.source));
  assert.equal(hash(file), actor.sourceSha256, 'Update the reviewed costume manifest before exporting ' + actor.name);
  assert.equal(file.readUInt32LE(0), file.length);
  assert.equal(file.readUInt16LE(4), 0xa5e0);
  assert.equal(file.readUInt16LE(12), 32);
  const count = file.readUInt16LE(6), width = file.readUInt16LE(8), height = file.readUInt16LE(10);
  const frames = [], durations = [], tags = {};
  let pos = 128, layers = 0;
  for (let index = 0; index < count; index++) {
    const end = pos + file.readUInt32LE(pos);
    assert.equal(file.readUInt16LE(pos + 4), 0xf1fa);
    durations.push(file.readUInt16LE(pos + 8));
    pos += 16;
    const data = Buffer.alloc(4 * width * height);
    let cels = 0;
    while (pos < end) {
      const next = pos + file.readUInt32LE(pos), type = file.readUInt16LE(pos + 4);
      assert(next >= pos + 6 && next <= end && end <= file.length);
      const chunk = file.subarray(pos + 6, next);
      if (type === 0x2004) {
        layers++;
        assert(chunk.readUInt16LE(0) & 1);
        assert.equal(chunk.readUInt16LE(2), 0);
        assert.equal(chunk.readUInt16LE(10), 0);
        assert.equal(chunk[12], 255);
      } else if (type === 0x2005) {
        cels++;
        const x = chunk.readInt16LE(2), y = chunk.readInt16LE(4), encoding = chunk.readUInt16LE(7);
        const w = chunk.readUInt16LE(16), h = chunk.readUInt16LE(18);
        assert(x >= 0 && y >= 0 && x + w <= width && y + h <= height);
        assert(chunk.readUInt16LE(0) === 0 && chunk[6] === 255 && (encoding === 0 || encoding === 2));
        const raw = encoding ? inflateSync(chunk.subarray(20)) : chunk.subarray(20);
        assert.equal(raw.length, 4 * w * h);
        for (let j = 0; j < h; j++) raw.copy(data, ((j + y) * width + x) * 4, j * w * 4, (j + 1) * w * 4);
      } else if (type === 0x2018) {
        let p = 10;
        for (let tag = 0; tag < chunk.readUInt16LE(0); tag++) {
          const start = chunk.readUInt16LE(p), stop = chunk.readUInt16LE(p + 2);
          assert(start <= stop && stop < count && chunk[p + 4] === 0);
          const length = chunk.readUInt16LE(p + 17);
          const name = chunk.toString('utf8', p + 19, p + 19 + length);
          assert(!Object.hasOwn(tags, name));
          tags[name] = [start, stop];
          p += 19 + length;
        }
      }
      pos = next;
    }
    assert.equal(cels, 1);
    for (let k = 0; k < data.length; k += 4) {
      if (data[k + 3] === 0) data.writeUInt32BE(0, k);
      else assert.equal(data[k + 3], 255);
    }
    frames.push(data);
  }
  assert.equal(layers, 1);
  assert.equal(pos, file.length);
  assert(tags.idle);
  return { width, height, frames, durations, tags };
}

function version(width, height, data) {
  const size = Buffer.alloc(8);
  size.writeUInt32LE(width);
  size.writeUInt32LE(height, 4);
  return hash(Buffer.concat([size, data])).slice(0, 12);
}

// PNG CRC-32. Node 20 supports the project, but predates zlib.crc32.
function pngChunk(type, payload) {
  const bytes = Buffer.alloc(12 + payload.length);
  bytes.writeUInt32BE(payload.length);
  bytes.write(type, 4, 'ascii');
  payload.copy(bytes, 8);
  let crc = -1;
  for (const byte of bytes.subarray(4, -4)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  bytes.writeUInt32BE(~crc >>> 0, bytes.length - 4);
  return bytes;
}

function png(width, height, data) {
  assert.equal(data.length, width * height * 4);
  const head = Buffer.alloc(13), stride = width * 4;
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head.set([8, 6], 8);
  const rows = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    rows.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'), pngChunk('IHDR', head),
    pngChunk('IDAT', deflateSync(rows, {level: 9})), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function save(relativePath, data, check) {
  const location = path.resolve(root, relativePath);
  if (check) {
    assert(fs.readFileSync(location).equals(Buffer.from(data)), 'Stale actor file ' + relativePath);
    return;
  }
  fs.mkdirSync(path.dirname(location), {recursive: true});
  fs.writeFileSync(location, data);
}

// Node releases may encode identical scanlines with different DEFLATE
// blocks. Both copies must still be byte-identical. Only our single-IDAT
// layout is accepted. Compare the CRC-protected chunks and the original RGBA rows.
function saveSheet(filename, sheet, check) {
  const targets = ['apps/web/public/hub/characters/r11', 'assets/generated/characters/station-r11']
    .map(dir => path.join(dir, filename));
  if (!check) {
    for (const file of targets) save(file, sheet, false);
    return;
  }
  const [a, b] = targets.map(file => fs.readFileSync(path.join(root, file)));
  assert(a.equals(b), 'Different public and generated copies of ' + filename);
  if (a.equals(sheet)) return;
  const error = 'Stale or invalid PNG ' + filename;
  // PNG signature + IHDR (33 bytes), IDAT (12 bytes + payload), IEND (12 bytes).
  assert(a.subarray(0, 33).equals(sheet.subarray(0, 33)) && a.subarray(-12).equals(sheet.subarray(-12)), error);
  const payload = a.subarray(41, -16);
  assert(a.subarray(33, -12).equals(pngChunk('IDAT', payload)), error);
  const rows = inflateSync(sheet.subarray(41, -16));
  const {buffer, engine} = inflateSync(payload, {info: true, maxOutputLength: rows.length});
  assert(engine.bytesWritten === payload.length && buffer.equals(rows), error);
}

// Match adjacent actions without baking any particular station light into
// the costumes. Keep a short fabric edge inside the dark silhouette.
const tones = require('../../assets/source/characters/station-r11/tones.json');
function recolor(name, frame, drop = 0) {
  const palette = tones[name];
  if (!palette) return frame;
  assert.equal(frame.length, 32 * 48 * 4);
  for (let i = 0; i < frame.length; i += 4) {
    if (!frame[i + 3]) continue;
    const color = palette.colors[frame.toString('hex', i, i + 3)];
    if (color) frame.write(color, i, 3, 'hex');
  }
  const edge = (top, bottom, color) => {
    for (let y = top + drop; y <= bottom + drop; y++) {
      const row = y * 32 * 4;
      for (let i = row; i < row + (32 - 2) * 4; i += 4) {
        if (frame[i + 3] && frame[i + 7] && frame[i + 11]) {
          frame.write(color, i + 4, 3, 'hex');
          break;
        }
      }
    }
  };
  edge(3, 5, palette.hairLight);
  edge(name === 'shift-worker' ? 14 : 12, 16, palette.seam);
  edge(18, 19, palette.seam);
  edge(31, 33, palette.trouserSeam);
  edge(37, 38, palette.trouserSeam);
  edge(43, 43, palette.bootLight);
  return frame;
}

module.exports = { readActor, version, png, save, saveSheet, recolor };
