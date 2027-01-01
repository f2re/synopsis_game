import type { DayPhase } from '../../bridge/WorldBridge.ts';
import type { WorldInteractionTarget } from '../../runtime/uiPreferences.ts';

export const R09_SOURCE_WIDTH = 512;
export const R09_SOURCE_HEIGHT = 288;
export type R09ViewMode = 'overview' | 'detail';

/** Entrances belong to one authored scene, regardless of screen orientation. */
export const R09_ENTRANCES = [
  { id: 'codepost', label: 'Кодовый пост', x: 228, y: 175, state: 'active' },
  { id: 'archive', label: 'Архив', x: 317, y: 211, state: 'available' },
  { id: 'cartography', label: 'Карты и анализ', x: 86, y: 192, state: 'available' },
  { id: 'radar', label: 'Радар', x: 75, y: 115, state: 'available' },
  { id: 'lab', label: 'Аэрология', x: 363, y: 151, state: 'available' },
  { id: 'hall', label: 'Турнирный зал', x: 449, y: 213, state: 'available' },
] as const;

// Threshold centres on the new 1024×576 plates, in half-resolution world units.
const QUAY_DOORS = {
  codepost: [234, 170], archive: [318, 204], cartography: [83, 179],
  radar: [110, 100], lab: [397, 137], hall: [441, 204],
} as const;

export function stationDoors(quay: boolean) {
  return quay ? R09_ENTRANCES.map(entry => {
    const [x, y] = QUAY_DOORS[entry.id];
    return { ...entry, x, y };
  }) : R09_ENTRANCES;
}

// Facade centres, in the same 512×288 artwork as the door thresholds.
// Sign widths follow the painted fascia until text legibility takes priority.
const SIGNS = {
  codepost: [235, 104, 81, 132],
  archive: [324, 151, 54, 80],
  cartography: [83, 145, 74, 142],
  radar: [88, 73, 42, 84],
  lab: [395, 91, 54, 112],
  hall: [439, 155, 76, 140],
} as const;

export interface R09Viewport {
  bufferWidth: number; bufferHeight: number; cssWidth: number; cssHeight: number;
  mode: R09ViewMode;
  pixelRatio: number; zoom: number; offsetX: number; offsetY: number;
  centerX: number; centerY: number; portrait: boolean;
  safeTop: number; safeBottom: number;
  visibleSourceBounds: [number, number, number, number];
  canPanLeft: boolean; canPanRight: boolean;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const positive = (value: number, fallback: number) => Number.isFinite(value) && value > 0 ? value : fallback;
const RADAR_DOME_TOP = 22;
const FRACTIONAL_CAMERA_BIAS = .1;
const TOUCH_TARGET_SIZE = 44;
// Planted soles of the east colleague on the archive terrace (r09CrowdPlan).
const ARCHIVE_FOOT_Y = 222;
const LOWER_ENTRANCE_Y = Math.max(...R09_ENTRANCES.map(({ y }) => y));

/** Both views share one camera and the original terrace coordinates. */
export function r09Viewport(bufferWidth: number, bufferHeight: number, pixelRatio = 1, requestedMode?: R09ViewMode, requestedCenterX?: number, quay = false): R09Viewport {
  const width = Math.max(1, Math.round(positive(bufferWidth, 512)));
  const height = Math.max(1, Math.round(positive(bufferHeight, 288)));
  const ratio = positive(pixelRatio, 1);
  const cssWidth = width / ratio, cssHeight = height / ratio;
  const portrait = cssWidth / cssHeight < 1.1;
  const mode = requestedMode ?? (portrait ? 'detail' : 'overview');
  const safeTop = cssHeight <= 440 ? 72 : 82;
  const twoRowDock = cssWidth <= 760 && (cssWidth < cssHeight || cssHeight > 540);
  const safeBottom = twoRowDock ? 160 : cssHeight <= 440 ? 76 : cssHeight <= 760 ? 88 : 98;
  if (mode === 'overview' && portrait) {
    const availableHeight = Math.max(1, height - (safeTop + safeBottom) * ratio);
    const fit = Math.min(width / R09_SOURCE_WIDTH, availableHeight / R09_SOURCE_HEIGHT);
    // Keep the 2× architecture texture on the backing-pixel grid where
    // the frame permits it. A narrow screen still shows the whole picture.
    const zoom = fit >= ratio ? Math.floor(fit * 2) / 2 : fit;
    // Fractional zoom can align independent texture edges with the center of
    // the same output pixel. Bias all planes together away from that tie.
    const bias = Number.isInteger(zoom) ? 0 : FRACTIONAL_CAMERA_BIAS;
    const offsetX = Math.round((width - R09_SOURCE_WIDTH * zoom) / 2) + bias;
    const offsetY = Math.round(safeTop * ratio + (availableHeight - R09_SOURCE_HEIGHT * zoom) / 2) + bias;
    return { bufferWidth: width, bufferHeight: height, cssWidth, cssHeight, pixelRatio: ratio, mode,
      zoom, offsetX, offsetY, centerX: (width / 2 - offsetX) / zoom, centerY: (height / 2 - offsetY) / zoom,
      portrait, safeTop, safeBottom, visibleSourceBounds: [0, 0, R09_SOURCE_WIDTH, R09_SOURCE_HEIGHT],
      canPanLeft: false, canPanRight: false };
  }
  const cover = Math.max(width / R09_SOURCE_WIDTH, height / R09_SOURCE_HEIGHT);
  // Keep the low eastern doorway reachable above the phone's two-row dock.
  const doorClearance = (safeBottom + TOUCH_TARGET_SIZE / 2) * ratio;
  const minimumPortraitZoom = portrait ? doorClearance / (R09_SOURCE_HEIGHT - LOWER_ENTRANCE_Y) : 0;
  // Architecture and people share two texels per scene unit. A whole
  // physical pitch therefore requires an even zoom, not just an integer.
  // Allow modest overscan but never cut away the doors to force it.
  const desktop = cssWidth >= 1000 && cssHeight >= 600 && !portrait;
  const even = Math.ceil(cover / 2) * 2;
  const fit = Math.min(width / R09_SOURCE_WIDTH, height / R09_SOURCE_HEIGHT);
  const overview = desktop && fit >= even * .9 ? even : cover;
  const nextEven = 2 * (Math.floor(overview / 2) + 1);
  const detail = desktop && fit >= nextEven * .6 ? nextEven :
    Math.max(1, Math.ceil(cover), Math.ceil(minimumPortraitZoom * 2) / 2, desktop ? Math.floor(overview) + 1 : 0);
  const zoom = mode === 'overview' ? overview : detail;
  const visibleWidth = width / zoom, visibleHeight = height / zoom;
  const desiredX = requestedCenterX !== undefined && Number.isFinite(requestedCenterX) ? requestedCenterX : portrait ? 228 : 256;
  const westEdge = visibleWidth / 2;
  const portraitY = Math.max(170, (quay ? QUAY_DOORS.hall[1] : LOWER_ENTRANCE_Y) - visibleHeight / 2 + doorClearance / zoom);
  // In a shallow close-up the new radar and laboratory sit higher. Move the
  // whole camera, never the hit targets, to clear both rows of controls.
  const west = desiredX <= westEdge + 1;
  const shortCenter = quay ? (west ? 148 : 174) : (west ? 165 : 190);
  const desiredY = portrait ? portraitY : cssHeight <= 560 ? shortCenter : 144;
  const x = clamp(desiredX, visibleWidth / 2, R09_SOURCE_WIDTH - visibleWidth / 2);
  // A landscape cover projects the whole authored width when it can. Keep
  // the radar's roof in the upper frame and let the dock overlay lower paving.
  // Keep the southernmost door and the colleagues' feet above the console
  // when a detail view is taller than the screen. Panning is horizontal only.
  const detailTop = height / 2 - desiredY * zoom;
  const lowerEdge = height - (safeBottom + 24) * ratio - LOWER_ENTRANCE_Y * zoom;
  const shadowEdge = height - (safeBottom + 8) * ratio - ARCHIVE_FOOT_Y * zoom;
  const top = mode === 'overview' ? safeTop * ratio - RADAR_DOME_TOP * zoom :
    desktop ? Math.min(detailTop, lowerEdge, shadowEdge) : detailTop;
  // Avoid a binary fraction here. At 1914 px, a 1/8 px bias places
  // the y=224 foreground edge exactly at the center of a backing pixel.
  const bias = Number.isInteger(zoom) ? 0 : FRACTIONAL_CAMERA_BIAS;
  const offsetX = clamp(Math.round(width / 2 - x * zoom), width - R09_SOURCE_WIDTH * zoom, 0) + bias;
  const offsetY = clamp(mode === 'detail' ? Math.floor(top) : Math.round(top), height - R09_SOURCE_HEIGHT * zoom, 0) + bias;
  const centerX = (width / 2 - offsetX) / zoom, centerY = (height / 2 - offsetY) / zoom;
  const left = Math.max(0, -offsetX / zoom), upper = Math.max(0, -offsetY / zoom);
  const right = Math.min(R09_SOURCE_WIDTH, (width - offsetX) / zoom);
  const bottom = Math.min(R09_SOURCE_HEIGHT, (height - offsetY) / zoom);
  return { bufferWidth: width, bufferHeight: height, cssWidth, cssHeight, pixelRatio: ratio, mode,
    zoom, offsetX, offsetY, centerX, centerY, portrait, safeTop, safeBottom,
    visibleSourceBounds: [left, upper, right - left, bottom - upper],
    canPanLeft: left > 1 / zoom, canPanRight: right < R09_SOURCE_WIDTH - 1 / zoom };
}

export function r09Pan(viewport: R09Viewport, direction: 'left' | 'right', quay = false): R09Viewport {
  if (!(direction === 'left' ? viewport.canPanLeft : viewport.canPanRight)) return viewport;
  return r09Viewport(viewport.bufferWidth, viewport.bufferHeight, viewport.pixelRatio, viewport.mode,
    viewport.centerX + (direction === 'left' ? -1 : 1) * viewport.visibleSourceBounds[2] * .68, quay);
}

// Reserve the right-hand camera panel with a small margin at every zoom.
function cameraPanel(viewport: R09Viewport) {
  const width = viewport.canPanLeft || viewport.canPanRight ? 176 : 76;
  return { x: viewport.cssWidth - width, y: 0, width, height: viewport.cssHeight <= 600 ? 118 : 128 };
}

/** Off-camera doors are absent from the hit map, not clamped onto a different
 * building. The panorama controls and route dock keep them reachable. */
export function r09EntranceTargets(viewport: R09Viewport, quay = false): WorldInteractionTarget[] {
  const { cssWidth, cssHeight, pixelRatio, zoom, offsetX, offsetY } = viewport;
  const size = cssWidth > 1000 ? 48 : TOUCH_TARGET_SIZE;
  const top = viewport.safeTop;
  const bottom = viewport.safeBottom;
  const panel = cameraPanel(viewport);
  const targets: WorldInteractionTarget[] = [];
  for (const entry of stationDoors(quay)) {
    const x = Math.round((offsetX + entry.x * zoom) / pixelRatio - size / 2);
    const y = Math.round((offsetY + entry.y * zoom) / pixelRatio - size / 2);
    if (x < 6 || x + size > cssWidth - 6 || y < top || y + size > cssHeight - bottom) continue;
    if (y < panel.height && x + size > panel.x) continue;
    if (targets.some((target) => Math.abs(target.x - x) < size && Math.abs(target.y - y) < size)) continue;
    targets.push({ id: entry.id, label: entry.label, state: entry.state, x, y, width: size, height: size });
  }
  return targets;
}

/** A sign shares a Tab stop with its door. On short landscape screens the
 * threshold can fall below the console while its sign is still in view. */
export function r09InteractionLayout(viewport: R09Viewport, quay = false): WorldInteractionTarget[] {
  const { cssWidth, cssHeight, pixelRatio, zoom, offsetX, offsetY, safeTop, safeBottom } = viewport;
  const targets = r09EntranceTargets(viewport, quay);
  const scale = zoom / pixelRatio;
  // Reserve the entire tap area, including transparent padding. On a phone
  // overview a short marker replaces the text rather than covering a door.
  const occupied = [...targets].map(({ x, y, width, height }) => ({ x, y, width, height }));
  occupied.push(cameraPanel(viewport));
  for (const entry of R09_ENTRANCES) {
    const target = targets.find(({ id }) => id === entry.id);
    const [cx, baseY, w, minWidth] = SIGNS[entry.id];
    // A 44px strip projects onto more of the wall at a small scale. Reserve
    // the upper edge of the dome and the lower trim of the tournament fascia.
    const closeSigns = scale < 1.9;
    const cy = !quay ? baseY :
      entry.id === 'cartography' ? (closeSigns ? 130 : 126) :
      closeSigns && entry.id === 'radar' ? 70 :
      entry.id === 'hall' && scale < 2.75 ? (closeSigns ? 166 : 162) : baseY;
    const sx = Math.round((offsetX + cx * zoom) / pixelRatio);
    const sy = Math.round((offsetY + cy * zoom) / pixelRatio);
    const widths = [Math.round(clamp(w * scale, minWidth, 276)), minWidth, TOUCH_TARGET_SIZE];
    for (const width of widths) {
      const left = sx - width / 2, upper = sy - TOUCH_TARGET_SIZE / 2;
      if (left < 4 || left + width > cssWidth - 4 || upper < safeTop || upper + TOUCH_TARGET_SIZE > cssHeight - safeBottom) continue;
      if (occupied.some(box => left < box.x + box.width + 2 && left + width + 2 > box.x &&
        upper < box.y + box.height + 2 && upper + TOUCH_TARGET_SIZE + 2 > box.y)) continue;
      const compact = width === TOUCH_TARGET_SIZE;
      if (target) {
        target.sign = { x: sx - target.x, y: sy - target.y, width, compact };
      } else {
        // This is an on-camera facade, never a relocated door.
        targets.push({ id: entry.id, label: entry.label, state: entry.state,
          x: left, y: upper, width, height: TOUCH_TARGET_SIZE, signOnly: true,
          sign: { x: width / 2, y: TOUCH_TARGET_SIZE / 2, width, compact } });
      }
      occupied.push({ x: left, y: upper, width, height: TOUCH_TARGET_SIZE });
      break;
    }
  }
  return targets;
}

export interface R09PhaseStyle { sky: number; scenery: number; water: number; lights: number; stars: number; }
export const R09_RAIN_TINTS = { sky: 0x97b2c9, scenery: 0xc3c6cc, water: 0x86a7be } as const;
const PHASES: Record<DayPhase, R09PhaseStyle> = {
  day: { sky: 0xffffff, scenery: 0xffffff, water: 0xffffff, lights: .06, stars: 0 },
  dawn: { sky: 0xe4bdd1, scenery: 0xd8d0da, water: 0xc5bbdb, lights: .7, stars: 0 },
  golden_hour: { sky: 0xffd7b2, scenery: 0xffe7c9, water: 0xf0d9c6, lights: .78, stars: 0 },
  twilight: { sky: 0xf68acb, scenery: 0xa293c1, water: 0x8394cc, lights: 1.05, stars: .2 },
  night: { sky: 0x303f71, scenery: 0x7785a4, water: 0x5578a6, lights: 1.13, stars: .65 },
  white_nights: { sky: 0x9db6cc, scenery: 0xabbcd2, water: 0x93b1c6, lights: .85, stars: .08 },
};
function multiplyTint(left: number, right: number): number {
  return (Math.round(((left >> 16) & 255) * ((right >> 16) & 255) / 255) << 16)
    | (Math.round(((left >> 8) & 255) * ((right >> 8) & 255) / 255) << 8)
    | Math.round((left & 255) * (right & 255) / 255);
}
export function r09PhaseStyle(phase: DayPhase, rain: boolean): R09PhaseStyle {
  const base = PHASES[phase] ?? PHASES.day;
  if (!rain) return { ...base };
  // Separate the cool wet air and water from stone and foliage, which retain
  // their warmer source colors under a more neutral reduction in daylight.
  return { sky: multiplyTint(base.sky, R09_RAIN_TINTS.sky), scenery: multiplyTint(base.scenery, R09_RAIN_TINTS.scenery),
    water: multiplyTint(base.water, R09_RAIN_TINTS.water), lights: Math.max(.58, base.lights), stars: 0 };
}

export function r09CloudOffset(timeMs: number, startX: number, width: number, still: boolean, index = 0): number {
  if (still) return 0;
  const seconds = Math.max(0, Number.isFinite(timeMs) ? timeMs : 0) / 1000;
  const travel = Math.floor(seconds * (.55 + index * .2));
  // Wrap only after the whole cloud has left the scene; it returns fully
  // outside the opposite edge. No visible jump at the authored starting point.
  return (startX + travel + width) % (R09_SOURCE_WIDTH + width) - width - startX;
}
