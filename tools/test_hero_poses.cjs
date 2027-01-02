/** STATION_BROWSER=chromium (or firefox) node tools/test_hero_poses.cjs
 * Uses the real Vite asset imports and browser decoder. Set STATION_SCREEN_EVIDENCE
 * to save a native-resolution contact sheet for separate visual review.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const playwright = require(require.resolve('playwright', {
  paths: [process.env.STATION_PLAYWRIGHT_MODULES || process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES || process.cwd()],
}));

async function checkPoses(saveSheet) {
  const { loadHero } = await import('/apps/web/src/features/avatar/heroArt.ts');
  const { paintHero } = await import('/assets/source/characters/hero-r16/paintHero.mjs');
  const faces = ['sasha', 'varya', 'misha', 'lera', 'zhenya'];
  const haircuts = ['wave', 'long', 'short', 'bob', 'curl'];
  const tops = ['center-jacket', 'field-jacket', 'shirt', 'sweater', 'hoodie'];
  const poses = [['idle', 0], ['idle', 22], ['submit', 0], ['think', 0], ['ready', 0], ['win', 0]];
  const width = 224, height = 192;
  const sheet = document.createElement('canvas');
  sheet.width = width * poses.length;
  sheet.height = height * faces.length * 2; // Native haircut and an alternate, both in another outfit.
  const context = sheet.getContext('2d');
  const groups = new Map();
  let count = 0;

  // Compare one factor at a time. Hair and upper clothing must actually
  // change shape. Recolouring a fixed body would fail both silhouette checks.
  function distinct(key, pixels, firstRow, lastRow, shapeOnly = false) {
    let hash = 2166136261;
    for (let i = firstRow * width; i < lastRow * width; i++) {
      hash = Math.imul(hash ^ (shapeOnly ? Number(pixels[i] !== 0) : pixels[i]), 16777619);
    }
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(hash);
  }

  for (const [f, characterId] of faces.entries()) {
    for (const [h, hair] of haircuts.entries()) {
      for (const [t, top] of tops.entries()) {
        const profile = {
          characterId, hair: 'hair.' + hair, top: 'top.' + top, skinTone: 'skin.warm',
          hairColor: 'haircolor.brown', headwear: 'headwear.none', bottom: 'bottom.jeans',
          footwear: 'footwear.sneakers', backpack: 'backpack.none', heldItem: 'held.none',
          companion: 'companion.none', badge: 'badge.none',
        };
        // A silhouette-only check cannot tell a neck from a lock of hair.
        // Dyeing long hair must change the crown but never the exposed throat.
        if (hair === 'long' && top === 'field-jacket') {
          for (const seated of [false, true]) {
            const direction = seated ? 'right' : 'down';
            const pages = await loadHero(profile, direction, seated, 'idle', true);
            for (const pan of [-2, 0, 2]) {
              const paint = hairColor => paintHero(pages, { ...profile, hairColor }, direction,
                'idle', 0, seated, { headX: pan, headY: pan, breath: 1 });
              const dark = paint('haircolor.black'), fair = paint('haircolor.blond');
              if (!dark.subarray(0, 40 * width * 4).some((v, i) => v !== fair[i]))
                throw Error('No hair tint on crown ' + characterId);
              const [cx, cy] = seated ? [106, 93] : [114, 71];
              for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 3; x <= cx + 3; x++) {
                const i = (y * width + x) * 4;
                if (!dark[i + 3] || dark[i] !== fair[i] || dark[i + 1] !== fair[i + 1] || dark[i + 2] !== fair[i + 2])
                  throw Error('Hair or gap across throat ' + [characterId, seated, pan, x, y]);
              }
            }
          }
        }
        if (t === 0 && h === f) {
          for (const direction of ['down', 'up', 'right', 'left']) {
            const pages = await loadHero(profile, direction, false);
            const bare = paintHero(pages, profile, direction);
            const crown = bare.findIndex((a, i) => i % 4 === 3 && a > 0) / (4 * width);
            if (crown < 10 || crown > 29) throw Error('Standing head scale ' + [characterId, direction, crown]);
            for (const item of ['cap', 'beanie', 'scarf', ...(direction === 'up' ? [] : ['goggles'])]) {
              const dressed = paintHero(pages, { ...profile, headwear: 'headwear.' + item }, direction);
              if (!bare.subarray(0, 100 * width * 4).some((v, i) => v !== dressed[i]))
                throw Error('Missing accessory ' + [characterId, direction, item]);
            }
          }
        }
        for (const [p, [pose, tick]] of poses.entries()) {
          const label = [characterId, hair, top, pose, tick].join('/');
          async function render(direction, avatar, at = tick) {
            const pages = await loadHero(avatar, direction, true, pose, true);
            const rgba = paintHero(pages, avatar, direction, pose, at, true);
            if (rgba.length !== width * height * 4) throw Error('Invalid frame size ' + label);
            return new Uint32Array(rgba.buffer, rgba.byteOffset, width * height);
          }
          const right = await render('right', profile);
          if (p === 0) {
            const typing = await render('right', profile, 4);
            // Same breath phase, with just the eyelids changing at tick 22.
            const eyesOpen = await render('right', profile, 21);
            const blinking = await render('right', profile, 22);
            const changed = (a, b, from, to) => a.subarray(width * from, width * to)
              .some((pixel, i) => pixel !== b[width * from + i]);
            if (changed(right, typing, 0, 140) || !changed(right, typing, 150, height))
              throw Error('Typing must move the hands independently of the face ' + label);
            if (!changed(eyesOpen, blinking, 40, 95) || changed(eyesOpen, blinking, 100, height))
              throw Error('Blink must change the eyes alone ' + label);
          }
          const left = await render('left', profile);
          const occupied = await render('right', { ...profile, heldItem: ['held.tablet', 'held.map-folder', 'held.pencil'][p % 3] });
          const rgba = new Uint8ClampedArray(right.buffer, right.byteOffset, right.byteLength);
          for (let y = 0; y < height; y++) {
            let run = 0, longest = 0;
            for (let x = 0; x < width; x++) {
              const i = y * width + x;
              if (right[i] !== left[y * width + width - 1 - x]) throw Error('Mirror mismatch ' + label);
              if (right[i] !== occupied[i]) throw Error('Desk hands are occupied ' + label);
              const alpha = rgba[i * 4 + 3];
              if (alpha !== 0 && alpha !== 255) throw Error('Fractional alpha ' + label);
              run = alpha && x >= 70 && x < 155 ? run + 1 : 0;
              longest = Math.max(longest, run);
            }
            // An absent neck or a narrow gap between tiles is a geometric failure.
            // A continuous bridge alone does not prove correct anatomical alignment.
            if (y >= 55 && y <= 120 && longest < 12) throw Error('Broken silhouette at row ' + y + ' ' + label);
          }
          distinct('face/' + [hair, top, p], right, 0, 90);
          distinct('hair/' + [characterId, top, p], right, 0, 90, true);
          distinct('top/' + [characterId, hair, p], right, 135, height, true);
          distinct('pose/' + [characterId, hair, top], right, 0, height);
          if (p < 2 || pose === 'win') distinct('expression/' + [characterId, hair, top], right, 0, 90);
          if (saveSheet && (h === f || h === (f + 1) % 5) && t === (f + 2) % 5) {
            const row = f * 2 + Number(h !== f);
            context.putImageData(new ImageData(rgba, width, height), p * width, row * height);
          }
          count++;
        }
      }
    }
  }
  const failures = [];
  for (const [key, variants] of groups) {
    const expected = key.startsWith('pose/') ? poses.length : key.startsWith('expression/') ? 3 : 5;
    if (variants.size !== expected) failures.push(key + ' has ' + variants.size + ' variants, expected ' + expected);
  }
  return { count, failures, sheet: saveSheet && sheet.toDataURL() };
}

(async () => {
  const engine = process.env.STATION_BROWSER || 'chromium';
  assert.ok(['chromium', 'firefox'].includes(engine));
  const root = path.resolve(__dirname, '..');
  const { createServer } = await import(pathToFileURL(require.resolve('vite', { paths: [path.join(root, 'apps/web')] })));
  const server = await createServer({
    root, configFile: false, publicDir: false, optimizeDeps: { noDiscovery: true },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  });
  let browser;
  try {
    await server.listen();
    browser = await playwright[engine].launch(engine === 'chromium' ? { executablePath: process.env.CHROMIUM_PATH } : {});
    const page = await browser.newPage();
    await page.route('**/poses.html', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto(new URL('/poses.html', server.resolvedUrls.local[0]).href);
    const output = process.env.STATION_SCREEN_EVIDENCE;
    const { count, failures, sheet } = await page.evaluate(checkPoses, Boolean(output));
    if (output) {
      fs.mkdirSync(output, { recursive: true });
      fs.writeFileSync(path.join(output, 'hero-poses-' + engine + '.png'), Buffer.from(sheet.split(',')[1], 'base64'));
    }
    assert.equal(failures.length, 0, failures.slice(0, 5).join('\n'));
    console.log('PASS:', engine, count, 'seated combinations with mirror and held-item comparisons');
  } finally {
    await browser?.close();
    await server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
