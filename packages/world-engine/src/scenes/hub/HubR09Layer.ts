import Phaser from 'phaser';
import { StationInteriors } from './r12Interiors';
import manifestJson from '../../assets/hub/r09-manifest.json';
import { worldBridge, type DayPhase } from '../../bridge/WorldBridge';
import { normalizeWorldPreferences } from '../../runtime/uiPreferences';
import { HubVegetationWindLayer } from './HubVegetationWindLayer';
import type { StationActorLighting } from './HubCharacterLayer';
import { prepareStationLight } from './r09Light';
import { r09ActorDepth } from './r09ActorLayout';
import { normalizeR01Weather, r01RainDrop, R01_RAIN_DROP_LIMIT } from './r01Environment';
import { stationDoors, R09_RAIN_TINTS, R09_SOURCE_HEIGHT, R09_SOURCE_WIDTH, r09CloudOffset, r09EntranceTargets, r09InteractionLayout, r09Pan, r09PhaseStyle, r09Viewport, type R09ViewMode, type R09Viewport } from './r09SceneModel';

interface StationAsset {
  id: string; role: string; key: string; url: string; width: number; height: number;
  originalSceneXY: number[]; anchorScenePx: number[]; depthSourceY: number;
  density?: number;
  dayKey?: string;
  foregroundOccludesActors?: boolean;
  motionReady?: boolean; wind?: { kind?: 'tree'|'shrub'|'grass'|'reed'|'flag'; rootFraction?: number; gain?: number };
  kind?: 'tree'|'shrub'|'grass'|'reed'|'flag'; rootFraction?: number; gain?: number;
}
interface Domain { rowSpans: number[][] }
interface StationManifest {
  review: { productionReady: boolean }; assets: StationAsset[];
  domains: { sky: Domain; water: Domain; cloudClip?: Domain };
  lightRegions: { maskRole: string; sourceBounds: number[]; tint: string; suggestedAlpha: number; verticalFalloff?: [number, number] }[];
}
export const R09_STATION_MANIFEST = manifestJson as unknown as StationManifest;

const vegetation = new Set(R09_STATION_MANIFEST.assets.filter(a => a.role === 'vegetation').map(a => a.key));
const movingAssets = R09_STATION_MANIFEST.assets.filter(a =>
  a.role === 'clouds' || vegetation.has(a.key) || (a.dayKey && vegetation.has(a.dayKey)));
export const stationAssets = (quay: boolean) => quay ? movingAssets : R09_STATION_MANIFEST.assets;
export const quayKeys = ['quay.sunset', 'quay.day', 'quay.night', 'quay.guide'];
const planterX: Record<string, number> = {
  'central-topiary': 160, 'left-planter-topiary': 290, 'right-planter-topiary': 311, 'east-walk-fir': 414,
};

// Phaser 4 ignores GeometryMask on WebGL. Use the same end-exclusive source
// spans on both renderers, without offscreen filter passes or new textures.
function indexRows(domain: Domain) {
  const rows = new Map<number, [number, number][]>();
  for (const [y, left, right] of domain.rowSpans) {
    const row = rows.get(y) ?? [];
    row.push([left, right]);
    rows.set(y, row);
  }
  return rows;
}
const WATER_ROWS = indexRows(R09_STATION_MANIFEST.domains.water);
const SKY_ROWS = indexRows(R09_STATION_MANIFEST.domains.sky);

function fillClippedRow(graphic: Phaser.GameObjects.Graphics, rows: ReturnType<typeof indexRows>, x: number, y: number, width: number) {
  for (const [left, right] of rows.get(y) ?? []) {
    const start = Math.max(left, x), end = Math.min(right, x + width);
    if (end > start) graphic.fillRect(start, y, end - start, 1);
  }
}

// The cloud drifts horizontally. Merge adjacent equal spans so the long,
// unobstructed section of sky needs just one visible crop.
function cloudRegions(domain?: Domain) {
  const regions: { left: number; right: number; top: number; bottom: number }[] = [];
  for (const [y, left, right] of domain?.rowSpans ?? []) {
    const above = regions.find(region => region.bottom === y && region.left === left && region.right === right);
    if (above) above.bottom++;
    else regions.push({ left, right, top: y, bottom: y + 1 });
  }
  return regions;
}
const CLOUD_REGIONS = cloudRegions(R09_STATION_MANIFEST.domains.cloudClip);

const SCENE_PLANE_DEPTHS: Record<string, number> = {
  sky: 0, water: 1, 'architecture-ground': 3, 'foreground-occluder': 31,
};
const NIGHT_TEXTURES = new Map(R09_STATION_MANIFEST.assets.flatMap(({ role, dayKey, key }) =>
  role === 'night-light' && dayKey ? [[dayKey, key] as const] : []));
const HAS_NIGHT_SKY = R09_STATION_MANIFEST.assets.some(({ role, key }) => role === 'sky' && NIGHT_TEXTURES.has(key));

// Sparse native pixels with irregular spacing and three brightness levels.
const STAR_GROUPS = [
  { opacity: .42, points: [[156, 28], [193, 17], [228, 35], [254, 29], [284, 20], [298, 47], [333, 30], [407, 26], [468, 21]] },
  { opacity: .66, points: [[174, 40], [217, 22], [271, 39], [319, 14], [342, 35], [440, 29]] },
  { opacity: 1, points: [[238, 17], [299, 32], [401, 17]] },
];

/** A single authored 512×288 terrace. Only extracted organic pixels move;
 * the ground, architecture, contact edges and camera registration are shared. */
export class HubR09Layer {
  private readonly images: { asset: StationAsset; image: Phaser.GameObjects.Image }[] = [];
  private readonly cloudImages: { asset: StationAsset; slices: Phaser.GameObjects.Image[]; offset: number }[] = [];
  private readonly receivers: { image: Phaser.GameObjects.Image; alpha: number }[] = [];
  private readonly canvasRenderer: boolean;
  private readonly webglClear?: { config: { backgroundColor: Phaser.Display.Color }; original: Phaser.Display.Color };
  private readonly canvasTints = new Map<string, { texture: Phaser.Textures.CanvasTexture; tint: number }>();
  private readonly waterGlints: Phaser.GameObjects.Graphics;
  private readonly fountain: Phaser.GameObjects.Graphics;
  private readonly stars: Phaser.GameObjects.Graphics;
  private readonly rain: Phaser.GameObjects.Graphics;
  private readonly focus: Phaser.GameObjects.Graphics;
  private readonly guide?: Phaser.GameObjects.Image;
  private readonly contact?: Phaser.GameObjects.Graphics;
  private readonly quay?: Phaser.GameObjects.Image;
  private sunsetView = false;
  private readonly interiors: StationInteriors;
  private readonly wind: HubVegetationWindLayer;
  private readonly unsubs: (() => void)[] = [];
  private viewport: R09Viewport;
  private requestedViewMode?: R09ViewMode;
  private requestedCenterX?: number;
  private phase: DayPhase = 'day';
  private weather = normalizeR01Weather(undefined);
  private preferences = normalizeWorldPreferences(undefined);
  private paused = false;
  private awaitingResumePaint = false;
  private clockMs = 0;
  private previousFrameTime?: number;
  private paintMs = 0;
  private diagnosticMs = 0;
  private waterFrame = 0;
  private focused: string | null = null;
  private disposed = false;

  constructor(private readonly scene: Phaser.Scene, initialPhase: DayPhase = 'day') {
    const renderer = scene.game.renderer;
    this.canvasRenderer = renderer.type === Phaser.CANVAS;
    if (renderer.type === Phaser.WEBGL) {
      const config = renderer.config as { backgroundColor: Phaser.Display.Color };
      this.webglClear = { config, original: config.backgroundColor };
    }
    this.viewport = r09Viewport(scene.scale.width, scene.scale.height, scene.registry.get('world.pixelRatio'));
    if (quayKeys.every(key => scene.textures.exists(key))) {
      for (const key of quayKeys) {
        scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
      }
      this.quay = scene.add.image(0, 0, 'quay.sunset').setOrigin(0, 0).setScale(.5).setDepth(0);
      // A local guide, independent of the account portrait. Keep both feet on
      // the half-unit grid and the shadow behind the soles in both renderers.
      this.contact = scene.add.graphics().setDepth(r09ActorDepth(249) - .01);
      this.contact.fillStyle(0x0d102b, .62).fillRect(164, 247.5, 20, 1.5).fillRect(166, 249, 16, 1);
      this.guide = scene.add.image(164.5, 208.5, 'quay.guide').setOrigin(0, 0).setScale(.5).setDepth(r09ActorDepth(249));
      this.unsubs.push(worldBridge.on<boolean>('ui:quay_sunset', enabled => {
        this.sunsetView = enabled;
        this.applyDayPhase(this.phase);
      }));
    }
    for (const asset of stationAssets(!!this.quay)) {
      scene.textures.get(asset.key).setFilter(Phaser.Textures.FilterMode.NEAREST);
      if (asset.role === 'clouds') {
        const slices = CLOUD_REGIONS.map(() => scene.add.image(asset.originalSceneXY[0], asset.originalSceneXY[1], asset.key)
          .setOrigin(0, 0).setDepth(.5));
        this.cloudImages.push({ asset, slices, offset: 0 });
        continue;
      }
      if (this.quay || !(asset.role in SCENE_PLANE_DEPTHS)) continue;
      const image = scene.add.image(asset.originalSceneXY[0], asset.originalSceneXY[1], asset.key)
        .setOrigin(0, 0).setDepth(SCENE_PLANE_DEPTHS[asset.role]);
      if (asset.density) image.setScale(1 / asset.density);
      this.images.push({ asset, image });
    }
    this.waterGlints = scene.add.graphics().setDepth(1.5);
    this.stars = scene.add.graphics().setDepth(.25);
    this.fountain = scene.add.graphics().setDepth(4);
    this.focus = scene.add.graphics().setDepth(35);
    this.rain = scene.add.graphics().setDepth(34);
    for (const region of this.quay ? [] : R09_STATION_MANIFEST.lightRegions) {
      const asset = R09_STATION_MANIFEST.assets.find((entry) => entry.role === region.maskRole);
      if (!asset) continue;
      const [x, y, width, height] = region.sourceBounds;
      const rows = region.verticalFalloff ? height : 1;
      const tint = Number.parseInt(region.tint.slice(1), 16);
      const key = this.canvasRenderer ? this.getCanvasTint(asset.key, tint, region.tint) : asset.key;
      for (let row = 0; row < rows; row++) {
        const falloff = region.verticalFalloff;
        const weight = falloff ? falloff[0] + (falloff[1] - falloff[0]) * row / Math.max(1, rows - 1) : 1;
        // A receiver fade follows native rows. Vertex-alpha interpolation
        // would introduce a smooth gradient within each enlarged pixel.
        const image = scene.add.image(0, 0, key).setOrigin(0, 0)
          .setCrop(x, y + (falloff ? row : 0), width, falloff ? 1 : height)
          .setDepth(32).setBlendMode(Phaser.BlendModes.ADD);
        if (!this.canvasRenderer) image.setTint(tint);
        this.receivers.push({ image, alpha: region.suggestedAlpha * weight });
      }
    }
    this.interiors = new StationInteriors(scene, !!this.quay);
    this.wind = new HubVegetationWindLayer(scene);
    this.wind.setPlacements(R09_STATION_MANIFEST.assets.filter((asset) => asset.role === 'vegetation').map((asset) => ({
      id: asset.id, textureKey: asset.key,
      anchorX: this.quay ? planterX[asset.id.split('.').at(-1)!] ?? asset.anchorScenePx[0] : asset.anchorScenePx[0], anchorY: asset.anchorScenePx[1],
      width: asset.width, height: asset.height,
      // The front balustrade occludes actors. Plants on the open terraces
      // sort by their planted foot, on the same depth scale as the actors.
      depth: asset.foregroundOccludesActors ? SCENE_PLANE_DEPTHS['foreground-occluder'] + .1 : r09ActorDepth(asset.depthSourceY),
      kind: asset.wind?.kind ?? asset.kind ?? 'shrub',
      rootFraction: asset.wind?.rootFraction ?? asset.rootFraction ?? .25,
      gain: asset.wind?.gain ?? asset.gain ?? 1.5,
    })));
    this.unsubs.push(
      worldBridge.on<{buildingId: string | null}>('ui:focus_building', ({buildingId}) => {
        this.focused = buildingId; this.drawFocus();
      }),
      worldBridge.on<'left'|'right'>('ui:station_pan', (direction) => {
        if (direction !== 'left' && direction !== 'right') return;
        const next = r09Pan(this.viewport, direction, !!this.quay);
        if (next === this.viewport) return;
        this.requestedCenterX = next.centerX; this.resize();
      }),
      worldBridge.on<R09ViewMode>('ui:station_view', (mode) => {
        if ((mode !== 'overview' && mode !== 'detail') || mode === this.viewport.mode) return;
        this.requestedViewMode = mode;
        this.requestedCenterX = undefined;
        this.resize();
      }),
      worldBridge.on<boolean>('ui:world_visible', (visible) => {
        if (this.paused !== !visible) {
          this.previousFrameTime = undefined;
          this.awaitingResumePaint = visible && !this.preferences.reducedMotion;
        }
        this.paused = !visible; this.syncMotion(); this.publishDiagnostics();
      }),
    );
    scene.events.on('ui:preferences', this.onPreferences, this);
    scene.scale.on(Phaser.Scale.Events.RESIZE, this.resize, this);
    this.preferences = normalizeWorldPreferences(scene.registry.get('ui.preferences'));
    this.paused = scene.registry.get('ui.world_visible') === false;
    this.weather = normalizeR01Weather(scene.registry.get('ui.weather'));
    this.resize(); this.syncMotion(); this.applyDayPhase(initialPhase);
  }

  // Phaser's Canvas image path applies alpha and blending but ignores sprite tint.
  // Reuse a mutable texture for each plane, fixed receiver or actor-light tier.
  private readonly getCanvasTint = (sourceKey: string, tint: number, variant = 'phase'): string => {
    if (tint === 0xffffff) return sourceKey;
    const key = `${sourceKey}_r09_canvas_${variant}`;
    let cached = this.canvasTints.get(key);
    if (cached?.tint === tint) return key;
    const original = this.scene.textures.get(sourceKey);
    const source = original.getSourceImage();
    // The station planes and character sheets are loaded from PNG sources.
    if (!('naturalWidth' in source) && !('getContext' in source)) return sourceKey;
    if (!cached) {
      // Phaser's pool may return an old opaque game canvas. Context alpha
      // cannot be changed after the first getContext call, even on resize.
      const canvas = source.ownerDocument.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      if (!canvas.getContext('2d', { alpha: true, willReadFrequently: true })) return sourceKey;
      const texture = this.scene.textures.addCanvas(key, canvas);
      if (!texture) return sourceKey;
      texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
      for (const name of original.getFrameNames()) {
        const { cutX, cutY, cutWidth, cutHeight } = original.get(name);
        texture.add(name, 0, cutX, cutY, cutWidth, cutHeight);
      }
      cached = { texture, tint };
      this.canvasTints.set(key, cached);
    }
    const context = cached.texture.getContext();
    context.clearRect(0, 0, source.width, source.height);
    context.drawImage(source, 0, 0);
    const pixels = context.getImageData(0, 0, source.width, source.height);
    const red = (tint >> 16 & 255) / 255;
    const green = (tint >> 8 & 255) / 255;
    const blue = (tint & 255) / 255;
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] *= red;
      pixels.data[i + 1] *= green;
      pixels.data[i + 2] *= blue;
    }
    context.putImageData(pixels, 0, 0);
    cached.tint = tint;
    return key;
  };

  private tintPlane(image: Phaser.GameObjects.Image, sourceKey: string, tint: number, relit = false): void {
    // A sky can change its solar phase while retaining the same rain tint.
    const cached = relit && this.canvasTints.get(sourceKey + '_r09_canvas_phase');
    if (cached) cached.tint = -1;
    const key = this.canvasRenderer ? this.getCanvasTint(sourceKey, tint) : sourceKey;
    if (relit || image.texture.key !== key) image.setTexture(key);
    if (!this.canvasRenderer) image.setTint(tint);
  }

  private readonly resolveNightTexture = (sourceKey: string, tint: number): string => {
    const key = NIGHT_TEXTURES.get(sourceKey) ?? sourceKey;
    return this.canvasRenderer ? this.getCanvasTint(key, tint) : key;
  };

  private usesNightSky(): boolean {
    return this.phase === 'night' && HAS_NIGHT_SKY;
  }

  private resize(): void {
    if (this.disposed) return;
    const ratio = this.scene.registry.get('world.pixelRatio') ?? 1;
    if (this.viewport.bufferWidth !== this.scene.scale.width || this.viewport.bufferHeight !== this.scene.scale.height || this.viewport.pixelRatio !== ratio) {
      this.requestedCenterX = undefined;
    }
    this.viewport = r09Viewport(this.scene.scale.width, this.scene.scale.height,
      ratio, this.requestedViewMode, this.requestedCenterX, !!this.quay);
    const view = this.viewport;
    // Canvas's roundPixels adds half a source pixel to each sprite size.
    // Fractional scales also need a shared unsnapped projection across planes.
    this.scene.cameras.main.setViewport(0, 0, view.bufferWidth, view.bufferHeight)
      .setZoom(view.zoom).centerOn(view.centerX, view.centerY).setRoundPixels(!this.canvasRenderer && view.mode === 'detail' && Number.isInteger(view.zoom));
    this.updateCameraBackground();
    worldBridge.emit('world:interaction_layout', r09InteractionLayout(view, !!this.quay));
    worldBridge.emit('world:station_view', { stationArt: 'r09', mode: view.mode, canPanLeft: view.canPanLeft, canPanRight: view.canPanRight });
    this.drawFocus(); this.drawRain(); this.publishDiagnostics();
  }

  private onPreferences(value: unknown): void {
    const next = normalizeWorldPreferences(value);
    if (this.preferences.reducedMotion !== next.reducedMotion) this.previousFrameTime = undefined;
    this.preferences = next;
    if (next.reducedMotion) this.awaitingResumePaint = false;
    this.syncMotion();
    // A still preference restores all environmental motion, not only foliage.
    if (this.preferences.reducedMotion) this.drawAmbient(true);
    this.drawRain(); this.publishDiagnostics();
  }

  private syncMotion(): void {
    this.wind.setEnvironment({ weather: this.weather.mode, reducedMotion: this.preferences.reducedMotion,
      lowPower: this.preferences.lowPower, paused: this.paused });
  }

  private updateCameraBackground(): void {
    const color = this.viewport.mode === 'overview' || this.phase === 'night' ? 0x101e25 : 0x21382b;
    if (this.webglClear) {
      // The station camera covers the framebuffer. Fill its background with
      // the existing WebGL clear instead of painting a second full-size quad.
      this.webglClear.config.backgroundColor = Phaser.Display.Color.IntegerToColor(color);
      return;
    }
    this.scene.cameras.main.setBackgroundColor(color);
  }

  applyDayPhase(phase: DayPhase): void {
    this.phase = phase;
    const rain = this.weather.mode === 'rain';
    const style = r09PhaseStyle(phase, rain);
    if (this.quay) {
      const plate = this.sunsetView ? 'sunset' : phase === 'day' ? 'day' :
        phase === 'night' || phase === 'twilight' ? 'night' : 'sunset';
      const tint = rain ? 0xacc2eb : this.sunsetView ? 0xffffff : phase === 'dawn' ? 0xffe5ed :
        phase === 'twilight' ? 0xffecca : phase === 'white_nights' ? 0xc3caff : 0xffffff;
      this.tintPlane(this.quay, 'quay.' + plate, tint);
      if (this.guide) this.tintPlane(this.guide, 'quay.guide', plate === 'night' ? 0xc5caff : tint);
    }
    const nightSky = this.usesNightSky();
    this.updateCameraBackground();
    for (const { asset, image } of this.images) {
      const nightKey = phase === 'night' ? NIGHT_TEXTURES.get(asset.key) : undefined;
      const tintRole = asset.role === 'sky' || asset.role === 'water' ? asset.role : 'scenery';
      const nightTint = rain ? R09_RAIN_TINTS[tintRole] : 0xffffff;
      const key = nightKey ?? asset.key;
      const relit = prepareStationLight(this.scene, asset, key, phase, rain);
      const grade = nightKey || asset.role === 'sky' ? nightTint : style[tintRole];
      this.tintPlane(image, key, grade, relit);
    }
    for (const { asset, slices } of this.cloudImages) {
      if (!nightSky) for (const image of slices) this.tintPlane(image, asset.key, style.sky);
    }
    if (phase === 'night' && NIGHT_TEXTURES.size > 0) {
      this.wind.setTint(rain ? R09_RAIN_TINTS.scenery : 0xffffff, this.resolveNightTexture, !this.canvasRenderer);
    } else {
      this.wind.setTint(style.scenery, this.canvasRenderer ? this.getCanvasTint : undefined);
    }
    this.interiors.light(style, rain, phase === 'night');
    this.receivers.forEach(({ image, alpha }) => image.setAlpha(Math.min(.65, alpha * style.lights)));
    this.stars.clear();
    if (!this.quay && !nightSky && style.stars > 0) {
      for (const { opacity, points } of STAR_GROUPS) {
        this.stars.fillStyle(0xd9e6f4, style.stars * opacity);
        for (const [x, y] of points) fillClippedRow(this.stars, SKY_ROWS, x, y, 1);
      }
    }
    this.drawAmbient(this.preferences.reducedMotion); this.drawRain(); this.publishDiagnostics();
  }

  setWeather(value: unknown): void {
    this.weather = normalizeR01Weather(value); this.syncMotion(); this.applyDayPhase(this.phase);
  }

  getActorLighting(): StationActorLighting {
    const style = r09PhaseStyle(this.phase, this.weather.mode === 'rain');
    const ambient = style.scenery;
    const red = Math.round((ambient >> 16) * .35 + 255 * .65);
    const green = Math.round((ambient >> 8 & 255) * .35 + 211 * .65);
    const blue = Math.round((ambient & 255) * .35 + 148 * .65);
    return {
      ambient,
      rain: this.weather.mode === 'rain',
      wetSteps: this.weather.mode === 'rain' && this.weather.animate,
      lowSun: this.weather.mode === 'clear' && (this.phase === 'golden_hour' || this.phase === 'dawn'),
      lamp: style.lights >= .7 ? red << 16 | green << 8 | blue : undefined,
      resolveTexture: this.canvasRenderer ? this.getCanvasTint : undefined,
    };
  }

  getEnvironment() {
    const animated = this.weather.mode === 'rain' && this.weather.animate && !this.paused && !this.preferences.reducedMotion && !this.preferences.lowPower;
    return { stationArt: 'r09', weather: this.weather.mode, rainDrops: animated ? R01_RAIN_DROP_LIMIT : 0, rainAnimated: animated };
  }

  private drawAmbient(still = false): void {
    const time = still ? 0 : this.clockMs;
    this.interiors.update(time, still || this.preferences.lowPower);
    const nightSky = this.usesNightSky();
    this.waterFrame = Math.floor(time / (this.preferences.lowPower ? 600 : 350));
    for (const [index, cloud] of this.cloudImages.entries()) {
      const start = cloud.asset.originalSceneXY[0], width = cloud.asset.width;
      cloud.offset = r09CloudOffset(time, start, width, still || nightSky || cloud.asset.motionReady !== true, index);
      const x = start + cloud.offset, y = cloud.asset.originalSceneXY[1];
      cloud.slices.forEach((image, i) => {
        const region = CLOUD_REGIONS[i];
        const left = Math.max(x, region.left), right = Math.min(x + width, region.right);
        const top = Math.max(y, region.top), bottom = Math.min(y + cloud.asset.height, region.bottom);
        const visible = !nightSky && (!this.quay || (this.phase === 'day' && !this.sunsetView)) && left < right && top < bottom;
        image.setVisible(visible);
        if (visible) image.setX(x).setCrop(left - x, top - y, right - left, bottom - top);
      });
    }
    const glintAlpha = this.phase === 'night' ? .17 : this.weather.mode === 'rain' ? .2 : .37;
    this.waterGlints.clear().fillStyle(0xd9e8dc, glintAlpha);
    // These horizontal native-pixel marks are clipped by the exact water
    // domain. Trees and shore edges are never water receivers.
    if (this.quay) {
      for (let i=0; i<8; i++) {
        const x = 315 + (i*13 + this.waterFrame) % 12;
        const y = 81 + (i*3) % 5;
        this.waterGlints.fillStyle(this.phase === 'day' ? 0xfff6d8 : 0xffcd8e, glintAlpha).fillRect(x,y,1 + i%3,.5);
      }
    } else for (let i = 0; i < 24; i++) {
      const right = i >= 7;
      const x = right ? 447 + (i * 17 + this.waterFrame) % 64 : 308 + (i * 7 + this.waterFrame) % 27;
      const y = right ? 97 + (i * 7) % 29 : 79 + (i * 3) % 9;
      if ((i + this.waterFrame) % 4 !== 0) fillClippedRow(this.waterGlints, WATER_ROWS, x, y, 2 + (i + this.waterFrame) % 3);
    }
    this.fountain.clear().fillStyle(0xd4e5da, glintAlpha);
    // Source-water strips independently inspected at native resolution. No
    // movement on the front stone rim (y212–215) or the armillary sphere.
    const fountainWater = this.quay ? [[209,214,4],[218,216,3],[232,215,4],[244,217,3],[222,219,6]] : [[220, 209, 4], [237, 209, 4], [194, 217, 4], [254, 218, 4], [214, 219, 5]];
    fountainWater.forEach(([x, y, width], index) => {
      if ((this.waterFrame + index) % 4 !== 0) this.fountain.fillRect(x, y, 1 + (this.waterFrame + index) % width, 1);
    });
  }

  private drawRain(): void {
    this.rain.clear();
    if (!this.getEnvironment().rainAnimated) return;
    const [left, top, width, height] = this.viewport.visibleSourceBounds;
    // Keep a single bounded population. Distant streaks travel more slowly
    // and span just one detail texel. No translucent full-screen wash.
    for (let i = 0; i < R01_RAIN_DROP_LIMIT; i++) {
      const near = i % 4 === 0;
      this.rain.fillStyle(0xd8e8e8, near ? .35 : .20);
      const drop = r01RainDrop(i, this.clockMs * (near ? 1 : .64), width, height);
      const x = Math.round(left + drop.x), y = Math.round(top + drop.y);
      const splashTop = Math.max(0, y);
      const splashBottom = Math.min(R09_SOURCE_HEIGHT, y + Math.max(2, Math.round(drop.length * (near ? 1 : .61))));
      if (x >= 0 && x < R09_SOURCE_WIDTH && splashBottom > splashTop) {
        this.rain.fillRect(x, splashTop, near ? 1 : .5, splashBottom - splashTop);
      }
    }
  }

  private drawFocus(): void {
    this.focus.clear();
    const entrance = stationDoors(!!this.quay).find(({ id }) => id === this.focused);
    if (!entrance) return;
    // Four corners mark the real threshold. React owns accessible facade signs.
    const { x, y } = entrance;
    this.focus.fillStyle(0xffdf9a, 1);
    for (const dx of [-6, 5]) for (const dy of [-6, 5]) {
      this.focus.fillRect(x + dx, y + dy, 2, 1);
      this.focus.fillRect(x + dx, y + dy - (dy > 0 ? 1 : -1), 1, 1);
    }
  }

  private publishDiagnostics(): void {
    if (this.disposed) return;
    const v = this.viewport;
    const assets = stationAssets(!!this.quay);
    const diagnostic = {
      stationArt: 'r09', panorama: this.quay ? 'r14' : 'r12', sunsetView: this.sunsetView, sourceCanvas: [512, 288],
      camera: { mode: v.mode, zoom: v.zoom, offsetX: v.offsetX, offsetY: v.offsetY, pixelRatio: v.pixelRatio,
        centerX: v.centerX, centerY: v.centerY, visibleSourceBounds: v.visibleSourceBounds,
        canPanLeft: v.canPanLeft, canPanRight: v.canPanRight },
      assets: { count: assets.length + (this.quay ? quayKeys.length : 0),
        estimatedRgbaBytes: assets.reduce((sum, asset) => sum + asset.width * asset.height * 4, this.quay ? (3 * 1024 * 576 + 37 * 82) * 4 : 0) },
      motion: { clockMs: this.clockMs, paused: this.paused, reducedMotion: this.preferences.reducedMotion,
        lowPower: this.preferences.lowPower, foliage: this.wind.getDiagnostics(),
        cloudOffsets: this.cloudImages.map(({ offset }) => offset), waterFrame: this.waterFrame },
      phase: this.phase, weather: this.weather.mode,
      staticGeometrySignature: 'r09:512x288:sourceScale1:source-registered',
      visiblePoiIds: r09EntranceTargets(v, !!this.quay).map(({ id }) => id),
    };
    this.scene.registry.set('world.station', diagnostic);
    worldBridge.emit('world:station_diagnostics', diagnostic);
  }

  update(deltaMs: number, frameTimeMs?: number): number {
    if (this.disposed || this.paused || this.preferences.reducedMotion) {
      this.previousFrameTime = undefined;
      return 0;
    }
    // Phaser's FPS-limited delta includes its accumulator remainder. Reusing
    // that value can advance scenery faster than wall time. Native frame
    // timestamps give one shared elapsed interval for the territory and NPCs.
    let elapsed = deltaMs;
    if (frameTimeMs !== undefined) {
      if (!Number.isFinite(frameTimeMs) || (this.previousFrameTime !== undefined && frameTimeMs < this.previousFrameTime)) return 0;
      elapsed = this.previousFrameTime === undefined ? 0 : frameTimeMs - this.previousFrameTime;
      this.previousFrameTime = frameTimeMs;
    } else this.previousFrameTime = undefined;
    const delta = Math.min(100, Math.max(0, Number.isFinite(elapsed) ? elapsed : 0));
    this.clockMs += delta; this.paintMs += delta; this.diagnosticMs += delta;
    const painted = this.wind.update(delta);
    const cadence = this.preferences.lowPower ? 200 : 100;
    if (this.paintMs >= cadence) { this.paintMs %= cadence; this.drawAmbient(); this.drawRain(); }
    // A background tab discards its first delta. Report the first actual
    // wind frame after returning, without waiting for a second of simulation
    // time on slow renderers or changing the regular sampling cadence.
    const resumed = this.awaitingResumePaint && painted;
    if (resumed) this.awaitingResumePaint = false;
    if (resumed || this.diagnosticMs >= 1000) {
      this.diagnosticMs %= 1000;
      this.publishDiagnostics();
    }
    return delta;
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.webglClear) this.webglClear.config.backgroundColor = this.webglClear.original;
    this.scene.scale.off(Phaser.Scale.Events.RESIZE, this.resize, this);
    this.scene.events.off('ui:preferences', this.onPreferences, this);
    this.unsubs.forEach((off) => off()); this.wind.destroy(); this.interiors.destroy();
    this.quay?.destroy();
    this.contact?.destroy();
    this.guide?.destroy();
    this.images.forEach(({ image }) => image.destroy());
    this.cloudImages.forEach(({ slices }) => slices.forEach(image => image.destroy()));
    this.receivers.forEach(({ image }) => image.destroy());
    for (const key of this.canvasTints.keys()) this.scene.textures.remove(key);
    this.canvasTints.clear();
    [this.waterGlints, this.fountain, this.stars, this.rain, this.focus].forEach(graphic => graphic.destroy());
    // React clears its own panorama on route/scene changes. An old Game can
    // finish its deferred destruction after a replacement has mounted; it
    // must not publish a global clear that erases the new scene's controls.
  }
}
