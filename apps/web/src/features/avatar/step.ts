import type { Sheets } from '../../../../../assets/source/characters/hero-r16/paintHero.mjs';

type Sheet = Sheets[string];
const tile = 112, height = 216, hip = 115, knee = 151, ankle = 184;
const width = tile * 5, start = (2 * height + hip) * width * 4;
const frames = 24;
const cache = new WeakMap<Sheet, { sheet: Sheet; strips: Map<number, Uint8ClampedArray> }>();

// Painted inside contour of the foreground trouser, cuff, laces and toe.
// Each outfit is registered a little differently in the side row.
const contour = [[115, 66], [140, 59], [157, 52], [175, 46], [184, 47],
  [190, 45], [194, 46], [198, 49], [202, 53], [205, 58], [209, 60]];
const registration = [0, 1, 2, 0, 2];
function divide(y: number) {
  for (let i = 1; i < contour.length; i++) {
    const [end, x] = contour[i];
    if (y > end) continue;
    const [begin, prev] = contour[i - 1];
    return Math.round(prev + (x - prev) * (y - begin) / (end - begin));
  }
  return tile;
}

function stride(outfits: Sheet, frame: number) {
  const src = outfits.pixels;
  const strip = new Uint8ClampedArray(width * (height - hip) * 4);
  const angle = frame * Math.PI * 2 / frames;
  for (const side of [-1, 1]) {
    const reach = side * Math.sin(angle);
    // The first and last quarter ease from/to rest, matching arena-stride.
    // The middle half-cycle carries the planted sole through all 16 pixels.
    const t = Math.min(frame, frames - frame) / (frames / 4);
    const footX = 8 * (t < 1 ? Math.sign(reach) * (.5 - .5 * Math.cos(t * Math.PI)) : reach);
    // Only the swinging foot lifts. The other sole stays planted while
    // the bent knee leads the shin. Both legs meet the original drawing.
    const lift = 4 * Math.max(0, side * Math.cos(angle)) * Math.abs(2 * reach);
    const kneeX = footX * .45 + lift;
    for (let y = hip; y < height; y++) {
      // Inverse sample the shortened shin, then translate the shoe rigidly.
      const sy = y <= knee ? y : y >= ankle - lift ? y + Math.round(lift)
        : knee + Math.round((y - knee) * (ankle - knee) / (ankle - lift - knee));
      if (sy >= height) break;
      const dx = Math.round(sy <= knee ? kneeX * (sy - hip) / (knee - hip)
        : kneeX + (footX - kneeX) * Math.min(1, (sy - knee) / (ankle - knee)));
      const seam = divide(sy);
      for (let col = 0; col < registration.length; col++) {
        const edge = seam + registration[col];
        const base = col * tile;
        const dest = ((y - hip) * width + base + dx) * 4;
        const source = start + ((sy - hip) * width + base) * 4;
        // Complete the occluded back heel from the same sneaker, six pixels
        // higher in perspective. The front leg is composited last.
        const overlap = Math.max(1, Math.min(12, Math.round((175 - sy) / 2)));
        const from = side === 1 ? 12 : sy >= 174 ? 40 : edge - overlap;
        const to = side === 1 ? Math.min(100, edge) : 100;
        for (let x = from; x < to; x++) {
          let i = source + x * 4;
          if (side === -1 && x < edge) {
            if (sy >= 210) break;
            i = sy >= 174 ? i + (6 * width - 21) * 4 : source + (edge + Math.min(5, edge - x)) * 4;
          }
          if (src[i + 3] < 120) continue;
          const d = dest + x * 4;
          strip[d] = src[i];
          strip[d + 1] = src[i + 1];
          strip[d + 2] = src[i + 2];
          strip[d + 3] = src[i + 3];
        }
      }
    }
  }
  return strip;
}

// For synchronous paintHero calls only. One working atlas per original sheet
// is reused across actors. Only the side leg strips are cached per phase.
export function stepSheet(outfits: Sheet, phase: number): Sheet {
  const frame = ((Math.round(phase * frames) % frames) + frames) % frames;
  if (!Number.isFinite(frame) || frame % (frames / 2) === 0 || outfits.width !== width ||
      outfits.pixels.length < width * height * 3 * 4) return outfits;
  let entry = cache.get(outfits);
  if (!entry) {
    entry = { sheet: { width, pixels: new Uint8ClampedArray(outfits.pixels) }, strips: new Map() };
    cache.set(outfits, entry);
  }
  let strip = entry.strips.get(frame);
  if (!strip) {
    strip = stride(outfits, frame);
    entry.strips.set(frame, strip);
  }
  entry.sheet.pixels.set(strip, start);
  return entry.sheet;
}
