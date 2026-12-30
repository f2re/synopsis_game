import Phaser from 'phaser';
import { drawBay, drawRidge } from './r09Horizon';
import { r09PhaseStyle, R09_RAIN_TINTS } from './r09SceneModel';
import type { DayPhase } from '../../bridge/WorldBridge';

/** Lighting in terrace coordinates. The colour pass only touches the four
 * registered stage planes. It never writes to the source, alpha or input map. */
type Plane = 'sky' | 'water' | 'architecture-ground' | 'foreground-occluder';
type Surface = { key: string; role: string; originalSceneXY: number[]; density?: number };
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const mix = (a: number, b: number, f: number) => a + (b - a) * f;
const square = (a: number) => a * a;
// A compact light, with zero slope at the outside edge.
function pool(x: number, y: number, cx: number, cy: number, w: number, h: number) {
  return square(Math.max(0, 1 - square((x - cx) / w) - square((y - cy) / h)));
}

// The lamps are registered to the existing lamp heads. Each lamp has a
// separate ground receiver so the hanging light never moves with the camera.
const LAMPS = [
  [109.5, 197.5, 115, 220, 24, 10],
  [198, 179, 202, 193, 13, 5],
  [271.5, 176, 269, 192, 11, 5],
  [293, 188, 294, 206, 16, 14],
  [423.5, 211, 418, 230, 17, 7],
  [477.5, 194, 471, 211, 14, 5],
] as const;

// The far shore is broken into groups. Silhouettes and light rhythms repeat
// in the water below them, behind the nearer trees and the radio mast.
const SHORE = [
  [445, 3, 3],
  [449, 5, 4],
  [454, 3, 6],
  [458, 5, 4],
  [464, 4, 2],
  [470, 3, 4],
  [473, 4, 7],
  [477, 2, 5],
  [481, 5, 3],
  [486, 3, 4],
  [490, 5, 2],
] as const;
function shoreHeight(x: number) {
  return 95.5 + Math.floor((x - 444) / 13);
}

function drawTown(p: Uint8ClampedArray, i: number, x: number, y: number, night: boolean, artificial: number) {
  for (const [sx, w, h] of SHORE) {
    if (x < sx || x >= sx + w || y < shoreHeight(x) - h) continue;
    const facade = x < sx + w * 0.65;
    p[i] = night ? 31 : facade ? 97 : 146;
    p[i + 1] = night ? 55 : facade ? 141 : 166;
    p[i + 2] = night ? 88 : facade ? 171 : 189;
    if (x % 1 === 0 && y % 1 === 0 && (3 * x + 7 * y) % 5 < 2 && y > shoreHeight(x) - h + 1) {
      p[i] += artificial * 196;
      p[i + 1] += artificial * 124;
      p[i + 2] += artificial * 35;
    }
    break;
  }
}

// Backlit cloud banks, in native pixels. The four octaves bend outlines,
// never pixel positions or the camera. No random seed changes between frames.
function field(x: number, y: number) {
  const a = Math.floor(x),
    b = Math.floor(y);
  const hash = (u: number, v: number) => {
    let n = Math.imul(u, 1367130551) ^ Math.imul(v, 181881761);
    n = Math.imul(n ^ (n >>> 13), 1213627009);
    return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
  };
  return mix(mix(hash(a, b), hash(a + 1, b), x - a), mix(hash(a, b + 1), hash(a + 1, b + 1), x - a), y - b);
}
function cloudBank(x: number, y: number) {
  const billows =
    field(x / 28, y / 10) * 0.55 +
    field(x / 9, y / 5) * 0.27 +
    field(x / 5, y / 2.5) * 0.13 +
    field(x / 2, y / 2) * 0.05;
  return billows - 0.13 * pool(x, y, 308, 61, 88, 26) + 0.07 * pool(x, y, 147, 39, 156, 28);
}

function skyPixel(
  p: Uint8ClampedArray,
  i: number,
  x: number,
  y: number,
  night: boolean,
  amber: boolean,
  late: boolean,
  wet: boolean
) {
  const h = clamp((y - 2) / 69);
  const wash = pool(x, y, 311, 67, 163, 56);
  // The sky cutout includes the tips of the aerials and part of the ridge.
  if (y > 20 && (x < 150 || (x >= 349 && x <= 353)) && p[i + 1] < (night ? 33 : 98)) return;
  if (x === 350 && y >= 61 && y <= 67) {
    // Lit edge of the anemometer pole, adjacent to its dark upright.
    p[i] = night ? 63 : 159;
    p[i + 1] = night ? 84 : 166;
    p[i + 2] = night ? 113 : 176;
    return;
  }
  const farLand = x < 141 && y > 54 && (night ? p[i + 1] < 86 : p[i + 1] < 169);
  if (farLand) {
    const lit = night ? 0 : wash * 30;
    p[i] = mix(p[i], night ? 68 : amber ? 222 : 180, 0.47) + lit;
    p[i + 1] = mix(p[i + 1], night ? 97 : amber ? 152 : 211, 0.43) + 0.4 * lit;
    p[i + 2] = mix(p[i + 2], night ? 151 : amber ? 189 : 225, 0.37);
    return;
  }
  // Preserve the drawn cloud crests and eliminate the broad horizontal
  // plateaus encoded in the clear-air part of the source texture.
  const crest = night ? clamp((p[i] - 42 - 87 * h) / 17) : clamp((p[i] - 208) / 34);
  const cloud = cloudBank(x, y) + crest * 0.25;
  const edge = cloud > 0.56 ? cloudBank(x + (x < 311 ? 2 : -2), y + 2) : 1;
  const high = Math.round(clamp((cloud - 0.56) * 9) * 4) / 4;
  const rim = Math.round(clamp((0.65 - edge) * 8) * high * 4) / 4;
  const shade = Math.round(clamp((cloud - 0.65) * 6) * 4) / 4;
  let r: number, g: number, b: number;
  if (night) {
    r = 11 + 45 * h * h + wash * 33 + high * 13 - shade * 10 + rim * 13;
    g = 23 + 79 * h + wash * 14 + high * 20 - shade * 19 + rim * 16;
    b = 59 + 103 * h + wash * 12 + high * 26 - shade * 26 + rim * 13;
  } else if (amber) {
    const key = clamp(0.96 * h * h + 0.45 * wash);
    r = mix(late ? 41 : 56, 255, key) + high * 37 + rim * 69 - shade * 54;
    g = mix(late ? 43 : 79, late ? 124 : 171, key) + high * 9 + rim * 52 - shade * 43;
    b = mix(late ? 102 : 153, 127, key) + high * 4 + rim * 17 - shade * 12;
    if (!wet && !late) {
      const d2 = square(x - 312) + square(y - 62);
      const halo = clamp((1 - d2 / 730) * 0.62);
      g += halo * 86;
      b += halo * 62;
      if (d2 < 29) {
        r = 255;
        g = 248;
        b = 204;
      }
    }
  } else {
    r = 44 + 134 * h + high * 68 - shade * 39 + rim * 47 + wash * 32;
    g = 125 + 92 * h + high * 35 - shade * 27 + rim * 23 + wash * 7;
    b = 196 + 49 * h + high * 13 - shade * 15 - rim * 4;
  }
  p[i] = r;
  p[i + 1] = g;
  p[i + 2] = b;
}

export function lightStationPlane(
  p: Uint8ClampedArray,
  width: number,
  height: number,
  plane: Plane,
  [ox, oy]: number[],
  density: number,
  phase: DayPhase,
  wet: boolean
) {
  const night = phase === 'night',
    late = phase === 'twilight';
  const amber = phase === 'golden_hour' || phase === 'dawn' || late;
  const artificial = night ? 1 : late ? 0.95 : amber ? 0.75 : wet ? 0.45 : 0.09;
  const sun = night || wet ? 0 : amber ? 1 : 0.58;
  // Only merge low-amplitude colour noise within a material. The original
  // contrast of masonry edges, railings, signage and silhouettes is retained.
  const src = plane === 'architecture-ground' ? p.slice() : undefined;
  // The distant landscape straddles two authored plates with different
  // Phaser tints. Match their final colour at the cut, including in rain.
  const style = r09PhaseStyle(phase, wet);
  const grade = night ? (wet ? R09_RAIN_TINTS.scenery : 0xffffff) : style.scenery;
  const sky = wet ? R09_RAIN_TINTS.sky : 0xffffff;
  const water = night ? (wet ? R09_RAIN_TINTS.water : 0xffffff) : style.water;
  const tint = plane === 'sky' ? sky : plane === 'water' ? water : grade;
  // Avoid clipping bright snow when the sky material darkens for rain.
  const gain = (shift: number) => Math.min((grade >> shift) & 255, (sky >> shift) & 255) / ((tint >> shift) & 255);
  const match = [gain(16), gain(8), gain(0)] as const;
  const hasRidge = plane === 'sky' || plane === 'architecture-ground';
  const stride = 4 * width;
  for (let row = 0; row < height; row++) {
    const y = row / density + oy;
    for (let col = 0; col < width; col++) {
      const i = row * stride + col * 4;
      if (!p[i + 3]) continue;
      const x = col / density + ox;
      if (y >= 75.5 && y < 87 && x >= 293.5 && x < 349 && (plane === 'water' || plane === 'architecture-ground')) {
        drawBay(p, i, x, y, night, amber, wet, match, field);
        continue;
      }
      if (hasRidge && y >= 31 && y < 112) {
        // The near plate carries the twilight tint, the sky has none.
        const skyLand = plane === 'sky';
        if (drawRidge(p, i, x, y, phase, wet, match, field, skyLand)) {
          if (x >= 445 && x < 495 && y >= 87 && y < shoreHeight(x)) drawTown(p, i, x, y, night, artificial);
          continue;
        }
      }
      if (plane === 'sky') {
        skyPixel(p, i, x, y, night, amber, late, wet);
        continue;
      }
      let r = p[i],
        g = p[i + 1],
        b = p[i + 2];
      if (plane === 'water') {
        const glint = x < 350 ? pool(x, y, 312 + ((row % 3) - 1) * 2, 78, 17, 12) : 0;
        const streak = Math.sin(1.46 * row + 0.7) * 0.25 + 0.72;
        r += glint * streak * (night ? 32 : amber ? 163 : 56);
        g += glint * streak * (night ? 16 : amber ? 68 : 37);
        b -= glint * (amber ? 66 : 4);
        if (x >= 444 && x < 491 && y > shoreHeight(x)) {
          const distance = y - shoreHeight(x);
          const fade = clamp(Math.min(x - 444, 491 - x) / 5);
          const mirage = fade * clamp(1 - distance / 11) * (0.44 + streak * 0.29);
          r = mix(r, night ? 25 : amber ? 182 : 112, mirage);
          g = mix(g, night ? 48 : amber ? 147 : 161, mirage);
          b = mix(b, night ? 84 : amber ? 166 : 182, mirage);
          for (const [sx, w] of SHORE) {
            if (sx % 3 === 1 || Math.abs(x - sx - w * 0.5 - Math.sin(row * 3 + sx) * 1.4) > 0.7 || row % 4 === 1)
              continue;
            const k = artificial * clamp(1 - (y - shoreHeight(x)) / (4 + w + (sx % 3))) * streak * 0.65;
            r += 141 * k;
            g += 73 * k;
            b += 12 * k;
            break;
          }
        }
      } else if (plane === 'foreground-occluder') {
        // Recess the parapet in cool shadow but retain warm sunlit caps.
        const lit = clamp((r + g - 267) / 140);
        r = r * (0.66 + lit * 0.36) + 3;
        g = g * (0.72 + lit * 0.28) + 6;
        b = b * (0.8 + lit * 0.21) + 7;
      } else {
        if (src && col && col < width - 1 && row && row < height - 1) {
          let sr = 2 * r,
            sg = 2 * g,
            sb = 2 * b,
            count = 2;
          for (let d = 0; d < 4; d++) {
            const j = i + (d === 0 ? -4 : d === 1 ? 4 : d === 2 ? -stride : stride);
            if (
              !src[j + 3] ||
              Math.abs(g - src[j + 1]) > 15 ||
              Math.abs(r - src[j]) > 18 ||
              Math.abs(b - src[j + 2]) > 18
            )
              continue;
            sr += src[j];
            sg += src[j + 1];
            sb += src[j + 2];
            ++count;
          }
          r = sr / count;
          g = sg / count;
          b = sb / count;
        }
        const luma = 0.27 * r + 0.6 * g + 0.13 * b;
        // Keep nearby trees, mast, domes and the lab out of the aerial haze.
        const farEdge = 67 + 13 * clamp((x - 254) / 54) + 25 * clamp((x - 412) / 43);
        const ridge = clamp((farEdge + 14 - y) / 22) * clamp((x - 83) / 58);
        const air =
          ridge *
          clamp((b - r - 4) / 31) *
          clamp((b - g + 15) / 29) *
          clamp((luma - 18) / 48) *
          (0.26 + 0.2 * clamp((y - 46) / 48));
        const backlight = pool(x, y, 312, 69, 151, 63);
        const key = sun * backlight;
        const centre = pool(x, y, 232, 148, 119, 111);
        const occluded = clamp((y - 151) / 68) * clamp((Math.abs(x - 233) - 70) / 114);
        const shadow = (1 - clamp((luma - 38) / 130)) * (0.42 + 0.48 * occluded);
        if (night) {
          // A split palette makes the unlit stone read as indigo or cool slate
          // without casting a blue veil over the actual warm windows.
          const blue = clamp((b - r) / 62);
          r += blue * (3 + luma * 0.035);
          g += blue * (3 + luma * 0.046);
          b -= blue * (b * 0.19);
        } else {
          r = (r - 106) * 1.045 + 106 + 14 * sun * centre - 8 * shadow;
          g = (g - 106) * 1.025 + 106 + 7 * sun * centre;
          b += 12 * shadow - 13 * sun * centre;
        }
        r = mix(r, night ? 80 : amber ? 243 : 188, air) + key * 41;
        g = mix(g, night ? 116 : amber ? 168 : 216, air) + key * 18;
        b = mix(b, night ? 167 : amber ? 162 : 220, air) + key * 3;
        // Late light skims the paving. The shaded side opens towards the
        // centre of the square. Retain some coloured bounce inside shadows.
        if (y > 188) {
          const shade = sun * clamp((y - 188) / 30) * clamp((x - 322 - (y - 219) * 1.5) / 54) * 0.39;
          r *= 1 - shade;
          g *= 1 - shade * 0.73;
          b = b * (1 - shade * 0.26) + shade * 23;
        }
        let warm = 0;
        if (y > 105 && y < 245) {
          // Shallow bounces under windows and in the recess of the two doors.
          warm =
            0.31 * pool(x, y, 234, 131, 54, 19) +
            0.44 * pool(x, y, 232, 172, 32, 18) +
            0.36 * pool(x, y, 307, 183, 29, 22) +
            0.35 * pool(x, y, 337, 219, 25, 11);
          if (y > 160)
            for (const [lx, ly, gx, gy, w, h] of LAMPS) {
              if (Math.abs(lx - x) > 33) continue;
              warm += 0.67 * pool(x, y, lx, ly, 17, 15) + 0.45 * pool(x, y, gx, gy, w, h);
              if (wet && y > ly) warm += 0.38 * pool(x, y, gx + (row % 3) * 0.5, gy, 3.5, 14);
            }
          // Pick up the light only on the metal of the armillary sphere.
          if (x >= 207 && x <= 245 && y >= 177 && y < 210 && luma > 76 && r > g * 0.87 && b < g * 1.45) {
            warm += 0.44 * clamp((luma - 76) / 57);
          }
        }
        r += warm * artificial * 112;
        g += warm * artificial * 58;
        b += warm * artificial * 12;
        // Quantise lit stone in material-sized steps, with finer steps in the
        // darkest shadows. No stochastic dithering and no filtering across cuts.
        const step = luma < 60 ? 4 : 6;
        r = Math.round(r / step) * step;
        g = Math.round(g / step) * step;
        b = Math.round(b / step) * step;
      }
      p[i] = r;
      p[i + 1] = g;
      p[i + 2] = b;
    }
  }
}

interface Plate {
  original: HTMLImageElement;
  phase: DayPhase;
  wet: boolean;
}
const plates = new WeakMap<Phaser.Textures.Texture, Plate>();

/** Replace each static PNG handle with one canvas of the same dimensions.
 * Texture count is constant. No GPU readback, per-frame pass or postprocess.
 * A new solar state always starts from the immutable source image. */
export function prepareStationLight(
  scene: Phaser.Scene,
  asset: Surface,
  key: string,
  phase: DayPhase,
  wet: boolean
) {
  const current = scene.textures.get(key);
  const previous = plates.get(current);
  if (previous && previous.phase === phase && previous.wet === wet) return;
  const original = previous?.original ?? current.getSourceImage();
  if (typeof HTMLImageElement === 'undefined' || !(original instanceof HTMLImageElement)) return;
  const canvas = previous
    ? (current as Phaser.Textures.CanvasTexture).getCanvas()
    : original.ownerDocument.createElement('canvas');
  if (!previous) {
    canvas.width = original.width;
    canvas.height = original.height;
  }
  const context = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(original, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  lightStationPlane(
    pixels.data,
    canvas.width,
    canvas.height,
    asset.role as Plane,
    asset.originalSceneXY,
    asset.density ?? 1,
    phase,
    wet
  );
  context.putImageData(pixels, 0, 0);
  if (previous) {
    (current as Phaser.Textures.CanvasTexture).refresh();
    previous.phase = phase;
    previous.wet = wet;
    return true;
  }
  const stagingKey = key + '_lighting';
  const replacement = scene.textures.addCanvas(stagingKey, canvas);
  if (!replacement) return;
  replacement.setFilter(Phaser.Textures.FilterMode.NEAREST);
  scene.textures.remove(key);
  scene.textures.renameTexture(stagingKey, key);
  plates.set(replacement, { original, phase, wet });
  return true;
}
