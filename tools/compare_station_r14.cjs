/** Usage: node tools/compare_station_r14.cjs <directory with six 1672×941 browser PNGs>.
 * Raw values, no resizing, masking or normalization. Live text and different
 * lighting affect every difference metric. No automated "beauty score". */
'use strict';
const { decodePng } = require('./test_station_r09_browser.cjs');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const dir = process.argv[2];
assert.ok(dir, 'Pass a capture directory, filenames must match the six concepts');
const refs = path.resolve(__dirname, '../design/pixel-art/v2');
const files = fs.readdirSync(refs).filter(n => /^0[1-6]_.*\.png$/.test(n)).sort();
assert.equal(files.length, 6);
const read = file => decodePng(fs.readFileSync(file));
const pixels = 1672 * 941;
function measure(img) {
  assert.deepEqual([img.width,img.height], [1672,941]);
  let chroma = 0, light = 0, edge = 0, previous;
  for (let n = 0; n < pixels; n++) {
    const i = n * img.channels;
    const r = img.pixels[i], g = img.pixels[i+1], b = img.pixels[i+2];
    const y = .2126*r + .7152*g + .0722*b;
    chroma += Math.max(r,g,b) - Math.min(r,g,b);
    light += y;
    if (n % img.width && Math.abs(previous - y) >= 24) edge++;
    previous = y;
  }
  return { chroma: +(chroma/pixels).toFixed(2), luma: +(light/pixels).toFixed(2),
    horizontalEdgesPct: +(100*edge/(pixels-img.height)).toFixed(2) };
}
const frames = files.map(name => {
  const a = read(path.join(refs,name)), b = read(path.join(dir,name));
  const concept = measure(a), game = measure(b);
  let difference = 0, equal = 0;
  for (let n = 0; n < pixels; n++) {
    let d = 0;
    for (let c = 0; c < 3; c++) d += Math.abs(a.pixels[n*a.channels+c]-b.pixels[n*b.channels+c]);
    difference += d;
    if (!d) equal++;
  }
  assert.ok(difference > 0, 'A reference image was supplied as a game frame');
  return { name, concept, game, equalRGB:equal, meanAbsoluteRGB:+(difference/(pixels*3)).toFixed(2) };
});
console.log(JSON.stringify({ totalPixels:pixels*files.length,frames },null,2));
