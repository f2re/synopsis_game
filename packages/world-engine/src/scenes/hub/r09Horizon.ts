import type { DayPhase } from '../../bridge/WorldBridge';

/** Relief profiles are in terrace coordinates. The gap above the bay stays
 * open for the low sun. A shoulder breaks the silhouette of each summit. */
type Profile = readonly [number, number][];
// prettier-ignore
const BACK: Profile = [
  [137, 61], [145, 54], [151, 50], [158, 52], [166, 49], [170, 49], [178, 44], [181, 46], [186, 46],
  [201, 55], [207, 54], [214, 50], [226, 49], [234, 46], [239, 49], [248, 51], [254, 48],
  [260, 48], [267, 44], [272, 46], [275, 46], [281, 51], [291, 52], [298, 58], [303, 59],
  [316, 69], [324, 70], [327, 69], [333, 66], [344, 64], [350, 58], [360, 56], [365, 53],
  [370, 55], [374, 55], [383, 49], [387, 51], [393, 50], [397, 46], [407, 43], [413, 44],
  [425, 37], [431, 39], [436, 38], [444, 44], [449, 45], [456, 43], [461, 45], [470, 49],
  [476, 48], [483, 54], [493, 48], [501, 49], [510, 45], [512, 45],
];
// prettier-ignore
const ROCK: Profile = [
  [137, 63], [145, 57], [151, 53], [158, 51], [164, 53], [169, 53], [177, 58], [189, 59], [198, 56],
  [208, 57], [215, 53], [228, 56], [232, 55], [243, 50], [248, 51], [253, 49], [258, 50],
  [268, 56], [272, 56], [276, 59], [282, 58], [290, 63], [297, 63], [307, 69], [319, 72],
  [325, 73], [334, 71], [350, 67], [361, 63], [372, 61], [381, 54], [386, 56], [394, 50],
  [400, 51], [404, 49], [409, 49], [414, 44], [417, 44], [423, 38], [427, 38], [430, 35],
  [433, 36], [438, 43], [442, 42], [447, 46], [451, 51], [457, 48], [461, 48], [464, 46],
  [468, 48], [472, 52], [478, 53], [482, 57], [488, 58], [495, 55], [502, 55], [512, 49],
];
// prettier-ignore
const SPUR: Profile = [
  [137, 60], [157, 62], [175, 60], [191, 66], [211, 62], [217, 63], [233, 59], [244, 62],
  [253, 65], [267, 62], [272, 63], [286, 69], [296, 69], [313, 76], [329, 77], [347, 72],
  [358, 73], [370, 66], [393, 63], [414, 65], [420, 63], [432, 67], [446, 69], [456, 65],
  [470, 65], [480, 61], [491, 62], [501, 59], [512, 58],
];
// prettier-ignore
const WOOD: Profile = [
  [137, 59], [148, 62], [162, 64], [174, 70], [191, 72], [207, 69], [221, 70], [239, 75],
  [267, 71], [288, 78], [319, 85], [338, 87], [367, 78], [382, 80], [395, 76], [412, 72],
  [424, 75], [441, 83], [453, 86], [467, 84], [479, 79], [487, 78], [494, 73], [505, 72], [512, 69],
];

type Colour = readonly [number, number, number];
// Farthest blue silhouette, rock in shade / sun, snow in shade / sun,
// wooded spur, foreground trees, air in the valley and low cloud.
type Paint = readonly [Colour, Colour, Colour, Colour, Colour, Colour, Colour, Colour, Colour];
// prettier-ignore
const DAY: Paint = [
  [149, 187, 220], [66, 113, 177], [144, 179, 204], [158, 194, 224], [251, 249, 228],
  [65, 122, 157], [37, 89, 118], [177, 218, 228], [231, 240, 232],
];
// prettier-ignore
const EVENING: Paint = [
  [195, 146, 193], [78, 86, 174], [193, 136, 166], [162, 147, 197], [255, 216, 184],
  [77, 94, 154], [34, 68, 117], [226, 162, 172], [255, 224, 192],
];
// prettier-ignore
const NIGHT: Paint = [
  [45, 70, 121], [23, 44, 87], [40, 70, 124], [63, 92, 144], [95, 126, 169],
  [19, 42, 79], [14, 31, 55], [59, 94, 134], [80, 106, 147],
];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number) => a + t * (b - a);
const step = (v: number, n: number) => Math.round(clamp(v) * n) / n;

function trace(points: Profile) {
  const heights = new Float32Array(1024);
  for (let i = 1; i < points.length; i++) {
    const [a, top] = points[i - 1],
      [b, bottom] = points[i];
    for (let x = a * 2; x <= Math.min(1023, b * 2); x++) heights[x] = mix(top, bottom, (x / 2 - a) / (b - a));
  }
  return (x: number) => heights[Math.max(274, Math.min(1023, Math.round(x * 2)))];
}

// Keep the far shore low. Compress only the high parts, leaving the bay
// and forest line on their authored rows. The slope normals follow the same curve.
const coastal = (profile: Profile) => trace(profile.map(([x, y]) => [x, y + Math.max(0, 64 - y) * 0.34]));
const back = coastal(BACK),
  rock = coastal(ROCK),
  spur = trace(SPUR),
  wood = trace(WOOD);

// Keep the instruments and trees of the fixed scene in front of the ranges.
// These bounds follow the *distant* side of each instrument, never a hit area.
function opening(x: number, y: number, green: number, night: boolean) {
  if (x < 141 || y < 31 || y > 111) return false;
  if (x < 350) {
    // Foreground silhouettes are dark blue on both native texture variants.
    if (y >= 58 && green < (night ? 56 : 133)) return false;
    if (x < 182) return y < 78;
    if (x < 189) return y < 80;
    if (x < 212) return y < 76 && (y < 71 || green > (night ? 57 : 142));
    if (x < 247) return y < Math.min(77, 69 + 0.054 * (x - 232) ** 2);
    if (x < 293.5) return y < 76;
    return y < 75.5;
  }
  if (x < 352 && y >= 58) return false;
  if (x < 388) {
    if (x < 355) return y < 74;
    return y < 71.5 || (x < 365 && y < 74 && green > (night ? 69 : 174));
  }
  if (x < 392 && y >= 67 && green < (night ? 60 : 140)) return false;
  if (x < 422) return y < 81;
  if (x < 427) return y < 91;
  if (x < 440) return y < 93;
  return y < 95.5 + Math.floor((x - 444) / 13) + Math.max(0, x - 479) * 0.4;
}

type Noise = (x: number, y: number) => number;
export function drawRidge(
  p: Uint8ClampedArray,
  i: number,
  x: number,
  y: number,
  phase: DayPhase,
  wet: boolean,
  grade: Colour,
  field: Noise,
  skyLand: boolean
) {
  if (skyLand) {
    if (x < 141 || (x === 350 && y >= 57 && y <= 67) || (x === 351 && y >= 57)) return false;
  } else if (!opening(x, y, p[i + 1], phase === 'night')) return false;
  // Finer outcrops are grouped into clusters, never stochastic one-pixel snow.
  const snowBelt = !wet && (x > 358 || x < 288);
  const detail = field(x / 2.15, 10) - 0.5;
  const farY = back(x) + detail * 2.6;
  const peakY = rock(x) + (field(x / 2.6, 15) - 0.5) * 2.7 + detail;
  if (y < farY && y < peakY) return false;

  const amber = phase === 'golden_hour' || phase === 'dawn' || phase === 'twilight';
  const night = phase === 'night';
  const colours = night ? NIGHT : amber ? EVENING : DAY;
  const [far, shadow, lit, blueSnow, whiteSnow, hill, pine, air, veil] = colours;
  const middle = spur(x) + (field(x / 3.1, 30) - 0.5) * 2.5 + detail;
  const trees = wood(x) + (field(x / 4.5, 6) - 0.5) * 2.4 + (field(x * 1.4, 1) - 0.5) * 2.1;
  const wash = clamp(1 - Math.abs(x - 312) / 110);
  let dark = far,
    light = air,
    sun = 0.25,
    fog = 0.15,
    cloud = 0;
  if (y >= trees) {
    dark = pine;
    light = hill;
    const patch = field(x / 12, y / 5) * 0.48 + field(x / 2, y / 3) * 0.36 + field(x * 1.4, y / 4) * 0.16;
    sun = step((patch - 0.4) * 2, 4);
    fog = clamp((y - trees) / 29) * 0.59;
  } else if (y >= middle) {
    // Overlapping slopes and thin bands of vapour at the foot of the range.
    dark = hill;
    light = air;
    const valley = field((x - 0.8 * y) / 16, y / 4.8) + 0.17 * field(x / 2, y / 3);
    sun = step(0.21 * valley + 0.47 * clamp((y - middle) / 18), 8);
    fog = 0.08;
  } else if (y >= peakY) {
    // Project the authored ridgeline downhill. As ravines fan out, the
    // sampled normal controls sun/shadow, while broken snow follows gullies.
    const side = x > 312 ? 1 : -1;
    const slope = x > 370 ? clamp((x - 430) / 32 + 0.48) : clamp((x - 250) / 40 + 0.48);
    const shear = 1.55 - 2.75 * slope;
    const depth = Math.max(0, y - peakY);
    const u = x + shear * depth * 0.43 + 0.72 * Math.sin(x * 0.43 + y * 0.9);
    const d = field(u / 3.6, y / 6.2);
    const drift = u + (field(u / 7, y / 4.1) - 0.5) * 4 + (field(u / 1.7, y / 2.1) - 0.5) * 1.5;
    const normal = ((rock(drift - 2.5) - rock(drift + 2.5)) / 5) * side;
    const groove = field(drift / 4, y / 13);
    const strata = field(drift * 0.44, y * 0.14) + 0.32 * d + 0.34 * field(x / 1.1, y / 1.2);
    sun = step(0.29 + normal * 0.8 + (strata - 0.8) * 2.3 + (groove - 0.5) * 0.73, 4);
    dark = shadow;
    light = lit;
    const snowLine =
      (x > 320 ? 45 : 48) + 9 * (field(drift * 0.165, y / 11) - 0.46) + (strata - 0.68) * 15 + (groove - 0.5) * 8;
    if (snowBelt && y < snowLine && (strata > 0.92 && depth < 5)) {
      dark = blueSnow;
      light = whiteSnow;
      sun = step(sun * 1.15 + (depth < 1 ? 0.24 : -0.15), 4);
    }
    fog = 0.1 + step((depth - 5) / 36, 12) * 0.65;
  } else {
    const crease = field((x + y * 0.76) / 6, y / 9);
    sun = step((y - farY) / 14 + (crease - 0.55) * 0.9, 4) * 0.64;
  }
  // Narrow, broken strata cross the slope. Keep mist away from the crest.
  if (y > peakY + 4) {
    const vapour = field(x / 21, y / 2.6) * 0.64 + field(x / 6, y / 1.4) * 0.24 + field(x / 3, y / 1.1) * 0.12;
    const line = 69 + Math.sin(x / 11) * 1.5 + 0.78 * Math.sin(x / 4.3);
    const lowBank = clamp(1 - Math.abs(y - line) / 5) * field(x / 17, y / 7);
    cloud = step((vapour + 0.44 * lowBank - 0.58) * 3.7, 5) * (night ? 0.24 : 0.66);
  }
  fog = clamp(fog + (wet ? 0.22 : 0) + wash * 0.32);
  for (let c = 0; c < 3; c++) {
    const surface = mix(dark[c], light[c], sun);
    const litAir = mix(air[c], veil[c], wash * 0.67);
    p[i + c] = mix(mix(surface, litAir, fog), veil[c], cloud) * grade[c];
  }
  return true;
}

/** A ribbon of water between the two distant slopes. These short strokes
 * follow the bay, independently of the animated glints clipped by the layer.
 * The coarser water plate and its finer shoreline share the same rows. */
export function drawBay(
  p: Uint8ClampedArray,
  i: number,
  x: number,
  y: number,
  night: boolean,
  amber: boolean,
  wet: boolean,
  match: Colour,
  field: Noise
) {
  const row = Math.floor(y);
  const left = 315 - (row - 75) * 3.1 + Math.sin(row * 1.15) * 4;
  const right = 321 + (row - 75) * 3 - Math.sin(row * 1.45) * 3;
  const bank = x < left || x > right;
  const wave = field(x / 4.5, row * 1.9);
  const reflection = step(1 - Math.abs(x - 312 - Math.sin(2 * row) * 3) / 12, 4);
  const glint = night || wet || bank ? 0 : reflection * (0.2 + wave);
  const breeze = step(wave, 4);
  const value = bank ? 0.08 + 0.16 * breeze : 0.37 + 0.43 * breeze;
  const r = (night ? 24 : amber ? 117 : 83) + value * (night ? 32 : 100) + glint * 167;
  const g = (night ? 48 : amber ? 117 : 151) + value * (night ? 42 : 97) + glint * 92;
  const b = (night ? 83 : amber ? 166 : 190) + value * (night ? 42 : 57) - glint * (amber ? 35 : 0);
  const shore = 86 - 3 * field(x / 7, 11) + (bank ? 0 : 1);
  const edge = clamp(Math.min((x - 293) / 1.5, (349 - x) / 1.5, (shore - y) / 3));
  p[i] = mix(p[i], r * match[0], edge);
  p[i + 1] = mix(p[i + 1], g * match[1], edge);
  p[i + 2] = mix(p[i + 2], b * match[2], edge);
}
