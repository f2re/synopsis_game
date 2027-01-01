/** Lifecycle/cadence checks with scene doubles; browser/GPU evidence is a separate gate. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { decodePng } = require('./test_station_r09_browser.cjs');
const ts = require(path.join(process.cwd(), 'apps/web/node_modules/typescript'));
for (const action of ['walk', 'rest']) {
  require('node:child_process').execFileSync(process.execPath, ['tools/assets/build_r11_' + action + '.cjs', '--check']);
}
const root = 'packages/world-engine/src/';
function moduleFrom(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(root + file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, { exports, require(id) { if (!(id in imports)) throw new Error(`Unexpected import: ${id}`); return imports[id]; } });
  return exports;
}
class Events {
  constructor() { this.events = new Map(); }
  on(name, fn, context) { const list = this.events.get(name) ?? []; list.push({ fn, context, once: false }); this.events.set(name, list); return this; }
  once(name, fn, context) { this.on(name, fn, context); this.events.get(name).at(-1).once = true; return this; }
  off(name, fn) { this.events.set(name, (this.events.get(name) ?? []).filter((listener) => listener.fn !== fn)); return this; }
  emit(name, ...values) { for (const listener of [...this.events.get(name) ?? []]) { if (listener.once) this.off(name, listener.fn); listener.fn.apply(listener.context, values); } }
  listenerCount() { return [...this.events.values()].reduce((n, list) => n + list.length, 0); }
}
const assets = moduleFrom('runtime/characterAssets.ts');
const preferences = moduleFrom('runtime/uiPreferences.ts');
const bridgeModule = moduleFrom('bridge/WorldBridge.ts');
const { worldBridge } = bridgeModule;
const faunaMotion = moduleFrom('scenes/hub/stationFaunaMotion.ts');
const r09Actors = moduleFrom('scenes/hub/r09ActorLayout.ts');
const r08Gait = moduleFrom('scenes/art/r08Gait.ts', {
  '../../assets/characters/r08-walk.json': require('../packages/world-engine/src/assets/characters/r08-walk.json'),
});
const r09Gait = moduleFrom('scenes/hub/r09Gait.ts', {
  '../../assets/characters/r11-walk.json': require('../packages/world-engine/src/assets/characters/r11-walk.json'),
  '../../assets/characters/r11-rest.json': require('../packages/world-engine/src/assets/characters/r11-rest.json'),
});
const courtyard = moduleFrom('scenes/hub/r11Courtyard.ts');
const crowd = moduleFrom('scenes/hub/stationCrowd.ts', { './r01Layout.ts': moduleFrom('scenes/hub/r01Layout.ts', {
  '../../runtime/worldPixelSurface.ts': moduleFrom('runtime/worldPixelSurface.ts'),
}) });
const { HubCharacterLayer, preloadHubCharacters } = moduleFrom('scenes/hub/HubCharacterLayer.ts', {
  phaser: { Textures: { FilterMode: { NEAREST: 0 } }, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } }, Loader: { Events: { FILE_LOAD_ERROR: 'loaderror', COMPLETE: 'complete' } } },
  '../../assets/hub/station-fauna.json': require('../packages/world-engine/src/assets/hub/station-fauna.json'),
  '../../bridge/WorldBridge': bridgeModule,
  '../../runtime/characterAssets': assets,
  '../../runtime/uiPreferences': preferences,
  './r01Layout': { getR01Layout(w, h) { return { width: w, height: h, portrait: w < h, shore: 150, zoom: 1 }; } },
  './stationCrowd': crowd,
  './stationFaunaMotion': faunaMotion,
  './r09Gait': r09Gait,
  './r11Courtyard': courtyard,
  './r09ActorLayout': r09Actors,
});
const pack = assets.parseCharacterManifest({ version: 1, artAcceptance: 'PASS', actors: [
  ['character.observer', 'npc'], ['character.vera', 'npc'], ['companion.pascal', 'npc'], ['npc.extra', 'npc'], ['legacy.player', 'player'], ['companion.tit', 'companion'],
].map(([id, role]) => ({ id, role, label: id, displayHeight: 64, pivot: [.5, .95], positions: { landscape: [300, 460], portrait: [200, 550] }, clips: {
  idle: { assetId: `${id}.idle`, url: `/hub/characters/${id.replaceAll('.', '-')}.png`, frameWidth: 64, frameHeight: 96, frameCount: 4, durationsMs: [100, 100, 100, 100] },
  ...(id === 'character.observer' ? { walk: { assetId: `${id}.walk`, facing: 'right', url: '/hub/characters/observer-walk.png', frameWidth: 64, frameHeight: 96, frameCount: 4, durationsMs: [100, 100, 100, 100] } } : {}),
} })), equipment: [ { id: 'held.tablet', assetId: 'item.tablet', url: '/hub/characters/tablet.png', displayHeight: 16, anchor: [.2, -.4] } ] });
function makeScene(withPack = true) {
  const images = [], graphics = [], ellipses = [];
  const store = new Map(withPack ? [['world.characters.manifest', pack]] : []);
  const texture = { source: [{ width: 256, height: 96 }], has: () => true, setFilter() {} };
  const scene = {
    images, graphics, ellipses, events: new Events(), scale: Object.assign(new Events(), { width: 960, height: 540 }),
    registry: { get(key) { return store.get(key); }, set(key, value) { store.set(key, value); }, remove(key) { store.delete(key); } },
    textures: { exists() { return true; }, get() { return texture; } },
    add: { ellipse(x, y, width, height, color, alpha) {
      const shadow = { x, y, width, height, color, alpha, visible: true, destroyCalls: 0,
        setPosition(x, y) { this.x = x; this.y = y; return this; },
        setDepth(depth) { this.depth = depth; return this; },
        setVisible(value) { this.visible = value; return this; },
        destroy() { this.destroyCalls++; },
      }; ellipses.push(shadow); return shadow;
    }, graphics() {
      const item = { rectangles: [], writes: 0,
        setDepth(value) { this.depth = value; return this; },
        clear() { this.rectangles = []; this.writes++; return this; },
        fillStyle(color, alpha) { this.color = color; this.alpha = alpha; return this; },
        fillRect(x, y, width, height) { this.rectangles.push({x, y, width, height, color: this.color, alpha: this.alpha}); return this; },
        destroy() { this.destroyed = true; },
      }; graphics.push(item); return item;
    }, image(x, y, key, frame) {
      const image = { x, y, key, frame, width: 64, height: 96, visible: true, frameWrites: 0, texture, depth: 0,
        setOrigin(x, y) { this.originX = x; this.originY = y; return this; },
        setScale(scale) { this.scale = scale; return this; },
        setPosition(x, y) { this.x = x; this.y = y; return this; },
        setDepth(depth) { this.depth = depth; return this; },
        setVisible(value) { this.visible = value; return this; },
        setFlipX(value) { this.flipX = value; return this; },
        setTexture(key, frame) { this.key = key; this.frame = frame; return this; },
        setTint(tint) { this.tint = tint; return this; },
        setFrame(frame) { this.frame = frame; this.frameWrites++; return this; },
        destroy() { this.destroyed = true; },
      };
      images.push(image); return image;
    } },
  };
  return scene;
}
worldBridge.clear();
const scene = makeScene(), layer = new HubCharacterLayer(scene);
const [observer, mentor, cat, extra] = scene.images;
assert.equal(scene.images.length, 4, 'Legacy player, selected companion and account equipment are not created');
assert.equal(observer.originY, .95, 'Authored NPC foot pivot survives scene construction');
layer.update(100); assert.equal(observer.frame, 1); assert.equal(cat.frame, 1); assert.equal(extra.frame, 0);
layer.update(100); assert.equal(observer.frame, 2);
worldBridge.emit('ui:avatar_presentation', { heldItem: 'held.tablet', companion: 'companion.tit' });
assert.equal(scene.images.length, 4, 'An obsolete profile event cannot spawn a player or equipment');
scene.events.emit('ui:preferences', { reducedMotion: true });
assert.equal(observer.frame, 0); assert.equal(cat.frame, 0);
const frozenWrites = observer.frameWrites;
for (let i = 0; i < 12; i++) layer.update(100);
assert.equal(observer.frameWrites, frozenWrites);
assert.equal(scene.registry.get('world.characters.diagnostics').animatedActors, 0);
scene.events.emit('ui:preferences', { reducedMotion: false, lowPower: true });
layer.update(100); layer.update(100); assert.equal(observer.frame, 0);
layer.update(100); assert.equal(observer.frame, 3);
assert.equal(scene.registry.get('world.characters.diagnostics').animatedActors, 3);
assert.equal(scene.registry.get('world.characters.diagnostics').playerPresent, false);
scene.scale.width = 480; scene.scale.height = 780; scene.scale.emit('resize');
assert.equal(observer.x, 200); assert.equal(observer.y, 550);
layer.destroy();
assert.ok(scene.images.every((image) => image.destroyed));
assert.equal(scene.events.listenerCount(), 0); assert.equal(scene.scale.listenerCount(), 0);
const missing = makeScene(false), missingLayer = new HubCharacterLayer(missing);
assert.equal(missing.images.length, 0, 'Missing character art does not create a procedural personal substitute');
assert.equal(missing.registry.get('world.characters.diagnostics').artAccepted, false);
missingLayer.destroy();

// Employees still walk in their authored facing; wraps happen beyond both edges.
const ambientPack = structuredClone(pack);
ambientPack.actors = [{ ...ambientPack.actors[0], motion: { type: 'walk-across', direction: 'right', speed: 22 } }];
const ambientScene = makeScene();
ambientScene.registry.set('world.characters.manifest', assets.parseCharacterManifest(ambientPack));
const ambientLayer = new HubCharacterLayer(ambientScene), walker = ambientScene.images[0];
assert.equal(ambientScene.images.length, 1, 'Account equipment never attaches to a fixed employee NPC');
assert.equal(ambientScene.registry.get('world.characters.diagnostics').personalizationScope, 'saved-portrait');
let wrapped = false;
for (let i = 0; i < 600; i++) {
  const priorX = walker.x;
  ambientLayer.update(100);
  if (walker.x < priorX) { wrapped = true; assert.ok(priorX > 960); assert.ok(walker.x < -40); }
}
assert.ok(wrapped);
walker.setPosition(1100, walker.y);
ambientScene.events.emit('ui:preferences', { reducedMotion: true });
assert.equal(walker.x, 300);
const stillX = walker.x;
ambientLayer.update(100); assert.equal(walker.x, stillX); assert.equal(walker.frame, 0);
ambientLayer.destroy();

const visitorsScene = makeScene();
const generated = require('../apps/web/public/hub/characters/manifest.json');
const fauna = require('../packages/world-engine/src/assets/hub/station-fauna.json');
const productionPack = assets.parseCharacterManifest({ ...generated, actors: [...generated.actors, ...fauna.station] });
const productionGeometry = new Map(productionPack.actors.flatMap((actor) => Object.values(actor.clips).map((clip) => [
  assets.characterTextureKey(clip.assetId), { source: [{width: clip.frameWidth * clip.frameCount, height: clip.frameHeight}], has: () => true, setFilter() {} },
])));
// Exercise the complete published pack: the crowd must not suppress a fixed NPC.
for (const [width, height] of [[960, 540], [480, 780]]) {
  const stationScene = makeScene();
  stationScene.scale.width = width; stationScene.scale.height = height;
  stationScene.registry.set('world.characters.manifest', productionPack);
  stationScene.textures.get = (key) => productionGeometry.get(key);
  const stationLayer = new HubCharacterLayer(stationScene);
  const diagnostic = () => stationScene.registry.get('world.characters.diagnostics');
  const fixedIds = ['character.r01.observer', 'npc.r01.vera', 'companion.r01.pascal', 'animal_squirrel', 'bird_tit'];
  for (const id of fixedIds) assert.equal(diagnostic().actors.filter((actor) => actor.id === id).length, 1, `Published station must retain ${id} alongside its crowd`);
  assert.equal(diagnostic().visibleActors, 10, 'Five fixed actors and five autonomous staff remain visible without online visitors');
  assert.equal(diagnostic().animatedActors, 3, 'Observer, Vera and Pascal use exactly the existing three-actor budget');
  assert.equal(diagnostic().animationBudget, 3);
  assert.equal(diagnostic().characterClass, 'r02-station-actor');
  const definition = productionPack.actors.find(({id}) => id === 'character.r01.observer');
  const observer = stationScene.images.find(({key}) => key === assets.characterTextureKey(definition.clips.walk.assetId));
  assert(observer, 'The authored observer walk must reach the default scene');
  const point = width < height ? definition.positions.portrait : definition.positions.landscape;
  const patrol = definition.motion.patrol;
  assert(patrol, 'The published observer needs a bounded visible promenade');
  const bounds = width < height ? patrol.portrait : patrol.landscape;
  assert.deepEqual([observer.x, observer.y], [...point]);
  assert.equal(observer.depth, patrol.depth, 'The front promenade must remain in front of benches and fountain');
  assert.equal(observer.originY * definition.clips.walk.frameHeight, 46, 'The published foot support survives runtime placement');
  const vera = stationScene.images.find(({key}) => key === assets.characterTextureKey(productionPack.actors.find(({id}) => id === 'npc.r01.vera').clips.idle.assetId));
  const pascal = stationScene.images.find(({key}) => key === assets.characterTextureKey(productionPack.actors.find(({id}) => id === 'companion.r01.pascal').clips.idle.assetId));
  const frames = new Set(), facings = new Set(), positions = new Set();
  const initialVeraWrites = vera.frameWrites, initialPascalWrites = pascal.frameWrites;
  for (let frame = 0; frame < 240; frame++) {
    const lastX = observer.x;
    stationLayer.update(100); frames.add(observer.frame); facings.add(observer.flipX); positions.add(observer.x);
    assert(observer.x >= bounds[0] && observer.x <= bounds[1]);
    assert(Math.abs(observer.x - lastX) <= 3, 'Patrol endpoints must not wrap or teleport inside the scene');
    assert.equal(observer.y, point[1], 'Walking and turns share one stable foot line');
  }
  assert.equal(frames.size, 4, 'All four authored observer walk frames play while the crowd is active');
  assert.equal(facings.size, 2, 'The visible route turns back in both layouts');
  assert(positions.size > 2, 'The restored observer must move along its promenade');
  assert(vera.frameWrites > initialVeraWrites && pascal.frameWrites > initialPascalWrites, 'The observer must not starve Vera or Pascal animation');
  worldBridge.emit('server:station_presence', 99);
  assert.equal(diagnostic().visibleActors, 16, 'Online visitors remain bounded independently of fixed station actors');
  assert.equal(diagnostic().onlineVisitors, 6);
  assert.equal(diagnostic().actors.filter(({id}) => id === definition.id).length, 1);
  stationScene.events.emit('ui:preferences', { lowPower: true });
  assert.equal(diagnostic().onlineVisitors, 3);
  assert.equal(diagnostic().visibleActors, 13);
  assert.equal(diagnostic().animationBudget, 3);
  stationScene.events.emit('ui:preferences', { reducedMotion: true });
  assert.equal(diagnostic().animatedActors, 0);
  assert.deepEqual([observer.x, observer.y, observer.frame], [...point, 0]);
  assert.equal(observer.flipX, false, 'Reduced motion restores the authored facing as well as the start');
  stationLayer.update(100);
  assert.deepEqual([observer.x, observer.y, observer.frame], [...point, 0]);
  stationLayer.destroy();
  assert(stationScene.images.every(({destroyed}) => destroyed));
}
const crowdPack = assets.parseCharacterManifest({ ...generated, actors: generated.actors.filter(({role}) => role === 'crowd') });
const geometryByKey = new Map(crowdPack.actors.flatMap((actor) => Object.values(actor.clips).map((clip) => [
  assets.characterTextureKey(clip.assetId), { source: [{width: clip.frameWidth * clip.frameCount, height: clip.frameHeight}], has: () => true, setFilter() {} },
])));
visitorsScene.textures.get = (key) => geometryByKey.get(key);
visitorsScene.registry.set('world.characters.manifest', crowdPack);
visitorsScene.registry.set('server:station_presence', 1);
const visitorsLayer = new HubCharacterLayer(visitorsScene);
const diagnostics = () => visitorsScene.registry.get('world.characters.diagnostics');
assert.equal(diagnostics().onlineVisitors, 1, 'Registry seeds the first frame after a scene mount');
assert.equal(diagnostics().actors.filter(({state}) => state === 'sit').length, 2, 'Both benches have ambient occupants');
worldBridge.emit('server:station_presence', 0);
assert.equal(diagnostics().onlineVisitors, 0);
assert.equal(diagnostics().visibleActors, 5, 'Empty online count leaves autonomous station staff present');
worldBridge.emit('server:station_presence', 3);
assert.equal(diagnostics().onlineVisitors, 3);
worldBridge.emit('server:station_presence', 99);
assert.equal(diagnostics().onlineVisitors, 6, 'Large rosters respect the scene budget');
visitorsScene.events.emit('ui:preferences', {lowPower: true});
assert.equal(diagnostics().onlineVisitors, 3, 'Low-power mode limits extra sprites');
visitorsScene.events.emit('ui:preferences', {reducedMotion: true});
const stillPositions = visitorsScene.images.map(({x,y,key,frame}) => [x,y,key,frame]);
visitorsLayer.update(100);
assert.deepEqual(visitorsScene.images.map(({x,y,key,frame}) => [x,y,key,frame]), stillPositions);
assert.equal(diagnostics().actors.filter(({state}) => state === 'sit').length, 4, 'Reduced motion keeps both bench poses');
visitorsLayer.destroy();
worldBridge.emit('server:station_presence', 0);
assert.equal(diagnostics().onlineVisitors, 6, 'Destroyed scene no longer observes presence');
assert.ok(visitorsScene.images.every(({destroyed}) => destroyed));

for (const portrait of [false, true]) {
  const plan = crowd.stationCrowdPlan(portrait);
  const seated = plan.filter(({action}) => action === 'sit');
  assert.equal(seated.length, 4);
  for (const entry of seated) {
    assert.equal(crowd.stationCrowdPose(entry, 0, false, 6).facesLeft, true, 'Seated feet face the front edge of the bench');
    assert.equal(crowd.stationCrowdPose(entry, 0, true, 6).facesLeft, true);
  }
  const walker = plan.find(({id}) => id === 'rounds');
  const exactStart = crowd.stationCrowdPose(walker, 0, false, 0);
  const nextCycleStart = crowd.stationCrowdPose(walker, (walker.travelMs + 1100) * 2, false, 0);
  assert.deepEqual(exactStart, nextCycleStart);
  assert.notEqual(exactStart.x, crowd.stationCrowdPose(walker, 200, false, 0).x, 'Walker crosses a finite route');
  for (let time = 0; time < 6400; time += 100) {
    const talking = plan.filter(({visitors}) => !visitors).filter((entry) => crowd.stationCrowdPose(entry, time, false, 0).action === 'talk');
    assert.ok(talking.length <= 1, 'Colleagues take turns gesturing');
    const unmatched = plan.find(({id}) => id === 'visitor-2');
    assert.equal(crowd.stationCrowdPose(unmatched, time, false, 2).action, 'idle', 'A single waiting visitor does not gesture at empty air');
  }
}

// The async loader must retire callbacks on shutdown and avoid adding stale sheets.
const loaderScene = makeScene(false);
loaderScene.cache = { json: { exists() { return false; } } };
let enqueued = 0;
loaderScene.load = Object.assign(new Events(), { json() {}, spritesheet() { enqueued++; }, image() { enqueued++; } });
preloadHubCharacters(loaderScene);
assert.ok(loaderScene.load.listenerCount() > 0);
loaderScene.events.emit('shutdown');
assert.equal(loaderScene.load.listenerCount(), 0);
loaderScene.load.emit('filecomplete-json-hub.characters.manifest.v1', '', '', pack);
assert.equal(enqueued, 0, 'Late JSON completion after shutdown must not enqueue assets');
for (const portrait of [false, true]) {
  const moves = new Map([['animal_squirrel', new Set()], ['bird_tit', new Set()]]);
  for (let clock = 0; clock <= faunaMotion.STATION_FAUNA_CYCLE_MS; clock += 10) {
    let active = 0;
    for (const [id, actions] of moves) {
      const pose = faunaMotion.stationFaunaPose(id, clock, portrait);
      actions.add(pose.action);
      if (pose.action !== 'idle') active++;
      else assert.equal(pose.y, 0);
      assert.ok(Math.abs(pose.x) <= 33 && pose.y >= -17 && pose.y <= 0);
    }
    assert.ok(active <= 1, 'At most one authored fauna clip may animate');
  }
  assert.deepEqual([...moves.get('animal_squirrel')], ['idle', 'run']);
  assert.deepEqual([...moves.get('bird_tit')], ['idle', 'hop', 'flutter']);
}

// R09 reuses the same source pack while keeping actor geometry on its native
// courtyard. The camera may crop/pan, but must not restart a walk on resize.
const unchangedPack = JSON.stringify(productionPack);
const fixedR09 = new Set(['character.r01.observer', 'npc.r01.vera', 'companion.r01.pascal', 'animal_squirrel', 'bird_tit']);
const r09Loader = makeScene(false);
r09Loader.cache = { json: { exists: () => true, get: () => generated } };
r09Loader.load = new Events();
preloadHubCharacters(r09Loader, r09Gait.r09ActorClip);
r09Loader.load.emit('complete');
const r09Pack = r09Loader.registry.get('world.characters.manifest');
// Sheet dimensions alone cannot catch 16×24 source art repacked as 32×48.
// Look for internal colour edges across odd columns and rows in every cel.
for (const actor of r09Pack.actors.filter(actor => actor.clips.walk || actor.id === 'npc.r01.vera')) {
  for (const action of ['idle', 'walk', 'talk']) {
    const clip = actor.clips[action];
    if (!clip) continue;
    const { width, height, channels, pixels } = decodePng(fs.readFileSync(path.join('apps/web/public', clip.url.split('?')[0])));
    assert.deepEqual([width, height, channels], [clip.frameWidth * clip.frameCount, clip.frameHeight, 4]);
    assert.ok(clip.assetId.startsWith('character.r11.'));
    assert.deepEqual([clip.frameWidth, clip.frameHeight], [32, 48]);
    if (action === 'walk') assert.equal(clip.frameCount, 16);
    const upperBody = new Set();
    for (let frame = 0; frame < clip.frameCount; frame++) {
      const left = frame * clip.frameWidth;
      const rows = [];
      for (let y = 0; y < 27; y++) rows.push(pixels.subarray((y * width + left) * channels, (y * width + left + 32) * channels));
      upperBody.add(Buffer.concat(rows).toString('base64'));
      let horizontal = 0, vertical = 0;
      for (let y = 1; y < height; y++) for (let x = 1; x < clip.frameWidth; x++) {
        const i = (y * width + left + x) * channels;
        if (!pixels[i + 3]) continue;
        const colour = pixels.readUInt32BE(i);
        if (x % 2 && pixels[i - 1] && colour !== pixels.readUInt32BE(i - channels)) horizontal++;
        if (y % 2 && pixels[i + 3 - width * channels] && colour !== pixels.readUInt32BE(i - width * channels)) vertical++;
      }
      assert.ok(horizontal >= 10 && vertical >= 10, `${clip.assetId} frame ${frame} lost its native pixel detail`);
      if (action === 'walk') {
        // A half stride now has a separate contact drawing for every texel.
        const y = actor.pivot[1] * height - 1;
        const x = actor.pivot[0] * clip.frameWidth + 4 - (frame % 8);
        assert.ok(pixels[((y * width + left + x) * channels) + 3], 'The support boot stays on the sole line');
      }
    }
    assert.ok(upperBody.size >= 4, clip.assetId + ' needs distinct upper-body poses');
  }
}
const r09Geometry = new Map(r09Pack.actors.flatMap(actor => Object.values(actor.clips).map(clip => [
  assets.characterTextureKey(clip.assetId), { source: [{width: clip.frameWidth * clip.frameCount, height: clip.frameHeight}], has: () => true, setFilter() {} },
])));
// Sample a full wildlife cycle with the entire crowd. Position, facing and
// cel are taken from the rendered images, not from a duplicate motion model.
for (const hz of [30, 60]) {
  const scene = makeScene();
  scene.registry.set('world.characters.manifest', r09Pack);
  scene.registry.set('server:station_presence', 6);
  scene.textures.get = key => r09Geometry.get(key);
  const layer = new HubCharacterLayer(scene, { profile: 'r09' });
  const walkers = scene.images.filter(image => image.key.endsWith('.walk'));
  assert.equal(walkers.length, 5);
  const animals = scene.images.filter(image => /animal_squirrel|bird_tit/.test(image.key));
  assert.equal(animals.length, 2);
  const snapshot = () => walkers.map(({ x, y, flipX }) => [x, y, flipX]);
  const atStart = snapshot();
  const moved = new Set();
  for (let tick = 0; tick < 17 * hz; tick++) {
    const prior = walkers.map(({ x, y, key, frame }) => ({ x, y, key, frame }));
    layer.update(1000 / hz);
    walkers.forEach((image, i) => {
      const { x, y, key, frame } = prior[i];
      assert.equal(image.y, y, 'A planted foot stays on its path');
      assert.ok(Math.abs(image.x - x) <= image.scale + 1e-9, 'A walking visitor never skips a sprite texel');
      if (image.x !== x) moved.add(image);
      else if (image.key === key && key.endsWith('.walk')) assert.equal(image.frame, frame, 'No step in place');
      if (image.key === key && key.endsWith('.walk') && image.frame !== frame) {
        assert.equal(image.frame, (frame + 1) % 16, 'All sixteen support poses advance in sequence in either direction');
      }
    });
    for (const image of animals) {
      for (const value of [image.x, image.y]) {
        const cells = value / image.scale;
        assert.ok(Math.abs(Math.round(cells) - cells) < 1e-9, 'Fauna stays on the source sprite grid');
        if (!Number.isInteger(value)) moved.add(image);
      }
    }
  }
  assert.equal(moved.size, walkers.length + animals.length, 'All five routes and both scaled wildlife paths advance');
  const beforeEconomy = snapshot().slice(1);
  scene.events.emit('ui:preferences', { lowPower: true });
  for (let tick = 0; tick < 2 * hz; tick++) layer.update(1000 / hz);
  assert.deepEqual(snapshot().slice(1), beforeEconomy, 'Visitors hold their own ground in low power');
  scene.events.emit('ui:preferences', {});
  assert.deepEqual(snapshot().slice(1), beforeEconomy, 'Visitors resume without a jump');
  scene.events.emit('ui:preferences', { reducedMotion: true });
  assert.deepEqual(snapshot(), atStart, 'All routes restore their original anchors');
  scene.events.emit('ui:preferences', {});
  assert.deepEqual(snapshot(), atStart, 'Restoring motion cannot revive stale route phases');
  layer.destroy();
}
// The R14 route is requested by the scene, independent of cached textures.
{
  const quay = makeScene();
  quay.registry.set('world.characters.manifest', r09Pack);
  quay.textures.get = key => r09Geometry.get(key);
  const actors = new HubCharacterLayer(quay, { profile: 'r09', quay: true });
  const definition = r09Pack.actors.find(actor => actor.id === 'character.r01.observer');
  const key = assets.characterTextureKey(definition.clips.walk.assetId);
  const observer = quay.images.find(image => image.key === key);
  assert.deepEqual([observer.x, observer.y], [121, 219]);
  assert.equal(observer.depth, r09Actors.r09ActorDepth(219));
  assert.deepEqual([...r09Actors.r09CharacterDefinition(definition, true).motion.patrol.landscape], [116, 143]);
  actors.destroy();
}
for (const [width, height] of [[1366, 768], [390, 844], [844, 390]]) {
  const stationScene = makeScene();
  stationScene.scale.width = width; stationScene.scale.height = height;
  stationScene.registry.set('world.characters.manifest', r09Pack);
  stationScene.textures.get = (key) => r09Geometry.get(key);
  const stationLayer = new HubCharacterLayer(stationScene, { profile: 'r09' });
  const diagnostic = () => stationScene.registry.get('world.characters.diagnostics');
  const observerDefinition = r09Pack.actors.find(({ id }) => id === 'character.r01.observer');
  const walkKey = assets.characterTextureKey(observerDefinition.clips.walk.assetId);
  const idleKey = assets.characterTextureKey(observerDefinition.clips.idle.assetId);
  const observer = stationScene.images.find(({ key }) => key === walkKey);
  assert.deepEqual([observer.x, observer.y], [121, 217]);
  const architecture = require('../packages/world-engine/src/assets/hub/r09-manifest.json').assets.find(a => a.role === 'architecture-ground');
  assert.equal(observer.scale, 1 / architecture.density, 'The 48-pixel observer shares the 1024-pixel facade grid');
  for (const image of stationScene.images) assert.equal(image.scale, observer.scale, 'Every R09 costume and animal has one pitch');
  for (const actor of r09Pack.actors) {
    for (const clip of Object.values(actor.clips)) {
      assert.ok(Number.isInteger(clip.frameWidth * actor.pivot[0]));
      assert.ok(Number.isInteger(clip.frameHeight * actor.pivot[1]));
    }
  }
  assert.equal(observer.originY * observerDefinition.clips.walk.frameHeight, 46, 'Source foot pivot stays intact');
  assert.equal(observer.depth, r09Actors.r09ActorDepth(217));
  assert.equal(diagnostic().placementProfile, 'r09');
  assert.equal(diagnostic().visibleActors, 7, 'Five existing fixed actors and two colleagues, without invented online visitors');
  assert.equal(diagnostic().onlineVisitors, 0);
  assert.equal(diagnostic().playerPresent, false);
  assert.equal(diagnostic().actors.filter(({ state }) => state === 'sit').length, 0, 'No R01 seated pose floats over the new courtyard');
  assert.deepEqual(new Set(diagnostic().actors.filter(({ id }) => fixedR09.has(id)).map(({ id }) => id)), fixedR09);
  const shadows = stationScene.graphics[0];
  assert.equal(stationScene.ellipses.length, 0, 'R09 profile options never enable R08 per-actor ellipse shadows');
  assert.equal(stationScene.graphics.length, 1, 'One shared contact-shadow graphic, no per-actor textures');
  assert.equal(shadows.depth, 19.8);
  assert.equal(shadows.rectangles.length, 12, 'Four human figures have three quantised strips each');
  assert(shadows.rectangles.every(({x, y, width, height, alpha}) =>
    [x,y,width,height].every(value => Number.isInteger(value * 2)) && width <= 10 && height <= 2.5 && alpha <= .31));
  const ambient = 0x304060, lamp = 0xf4d782;
  stationLayer.applyLighting({ ambient, lamp });
  assert.equal(observer.tint, lamp);
  assert.equal(stationScene.images.find(image => image.key.includes('vera')).tint, lamp);
  assert.equal(stationScene.images.find(image => image.x === 344).tint, lamp);
  const east = stationScene.images.find(image => image.x === 357);
  assert.ok(east.tint > ambient && east.tint < lamp, 'Far side of the east footprint catches softer light');
  stationLayer.applyLighting({ ambient: 0xffffff });
  assert.equal(observer.tint, 0xffffff, 'Morning removes lamp accents');
  const sourceKeys = new Set(r09Geometry.keys());
  assert(stationScene.images.every(({key}) => sourceKeys.has(key)), 'Only accepted source textures are used');

  for (let frame = 0; frame < 37; frame++) stationLayer.update(100);
  const imageState = () => stationScene.images.map(({x,y,key,frame,flipX,scale}) => [x,y,key,frame,flipX,scale]);
  const beforeResize = imageState(), beforeShadowWrites = shadows.writes;
  stationScene.scale.width = height; stationScene.scale.height = width; stationScene.scale.emit('resize');
  assert.deepEqual(imageState(), beforeResize, 'R09 camera resize must preserve every position, facing and cel');
  assert.equal(shadows.writes, beforeShadowWrites, 'Camera resize does not rebuild native contact geometry');
  const priorX = observer.x;
  stationLayer.update(100);
  assert(Math.abs(observer.x - priorX) <= 1, 'Post-resize walk continues without a route restart');
  const frames = new Set(), facings = new Set(), rests = new Set(), restFrames = new Set();
  for (let frame = 0; frame < 240; frame++) {
    stationLayer.update(100);
    if (observer.key === walkKey) frames.add(observer.frame);
    if (observer.key === idleKey) {
      rests.add(observer.x);
      restFrames.add(observer.frame);
      assert.ok(observer.frame < 12, 'Clear weather stays in the logbook take');
      assert.ok(observer.x === 116 || observer.x === 156, 'Both feet are planted throughout the stop');
    }
    facings.add(observer.flipX);
    assert(observer.x >= 116 && observer.x <= 156 && observer.y === 217, 'Observer stays on the left paved passage');
    assert(stationScene.images.filter(({visible}) => visible).every(({x,y}) => x >= 0 && x <= 512 && y >= 0 && y <= 288));
  }
  assert.equal(frames.size, observerDefinition.clips.walk.frameCount); assert.equal(facings.size, 2);
  assert.deepEqual([...rests].sort(), [116,156], 'Observer idles before both turnarounds');
  assert.equal(restFrames.size, 12, 'Both stops expose the full dry-weather gesture');
  const inactive = imageState(), inactiveFrames = observer.frameWrites;
  for (let frame = 0; frame < 10; frame++) stationLayer.update(0);
  assert.deepEqual(imageState(), inactive, 'A paused scene with zero elapsed time cannot advance the route');
  assert.equal(observer.frameWrites, inactiveFrames);
  worldBridge.emit('server:station_presence', 99);
  assert.equal(diagnostic().onlineVisitors, 6);
  assert.equal(diagnostic().visibleActors, 13);
  assert.equal(shadows.rectangles.length, 30, 'Contact strips follow the actual visible population');
  stationScene.events.emit('ui:preferences', { lowPower: true });
  assert.equal(diagnostic().onlineVisitors, 3);
  assert.equal(diagnostic().visibleActors, 10);
  const lowPowerState = [observer.x, observer.frame, observer.key];
  stationLayer.update(100); stationLayer.update(100);
  assert.deepEqual([observer.x, observer.frame, observer.key], lowPowerState, 'Low-power position and cel wait for the same sample');
  stationLayer.update(100);
  assert.notDeepEqual([observer.x, observer.frame, observer.key], lowPowerState, 'Low-power observer still moves in bounded samples');
  stationScene.events.emit('ui:preferences', { reducedMotion: true });
  const frozen = imageState(), frozenShadows = shadows.writes;
  for (let frame = 0; frame < 80; frame++) stationLayer.update(100);
  assert.deepEqual(imageState(), frozen, 'Reduced motion holds cels, fauna and all routes');
  assert.equal(shadows.writes, frozenShadows);
  stationScene.events.emit('ui:preferences', {});
  assert.equal(observer.x, 121, 'Resume begins at the reduced-motion anchor rather than teleporting');
  stationLayer.destroy();
  const lastPopulation = diagnostic().onlineVisitors;
  worldBridge.emit('server:station_presence', 0);
  assert.equal(diagnostic().onlineVisitors, lastPopulation);
  assert(stationScene.images.every(({destroyed}) => destroyed) && shadows.destroyed);
  assert.equal(stationScene.events.listenerCount(), 0); assert.equal(stationScene.scale.listenerCount(), 0);
}
assert.equal(JSON.stringify(productionPack), unchangedPack, 'R09 runtime placement must not mutate the accepted pack');
assert.equal(r09Actors.r09CharacterDefinition({ ...productionPack.actors[0], id: 'prop.fountain' }), undefined, 'Unmapped scenery never becomes an actor');
assert.equal(r09Actors.r09CharacterDefinition({ ...productionPack.actors[0], role: 'player' }), undefined, 'The personal avatar stays a saved portrait');
const blockedFootprints = [
  [168, 178, 110, 53], // Existing fountain, rim and planted shoulder.
  [219, 230, 20, 25], // Central potted tree.
  [263, 227, 54, 32], // Raised foreground flower bed.
  [285, 139, 66, 74], // Archive facade and threshold.
  [2, 113, 160, 88], // Cartography room and foundation.
];
for (const plan of r09Actors.r09CrowdPlan()) {
  assert.notEqual(plan.action, 'sit');
  for (let clock = 0; clock < 30_000; clock += 100) {
    const pose = plan.action === 'walk' ? courtyard.courtyardRoute(plan, clock) : crowd.stationCrowdPose(plan, clock, false, 6);
    assert(!blockedFootprints.some(([x,y,w,h]) => pose.x >= x && pose.x <= x+w && pose.y >= y && pose.y <= y+h), `R09 ${plan.id} crosses an occupied ground footprint`);
  }
}

// Main's explicit R08 placement and distance-based gait must coexist with the
// R09 native profile without filtering out crowd wardrobe or sharing scales.
const r08Layout = moduleFrom('scenes/art/r08StationLayout.ts', {
  './r08PreviewModel.ts': moduleFrom('scenes/art/r08PreviewModel.ts'),
});
const { R08_CHARACTERS } = moduleFrom('scenes/art/r08StationCharacters.ts', {
  './r08StationLayout.ts': r08Layout, './r08Gait.ts': r08Gait,
});
const r08Scene = makeScene(false), originalGeneratedPack = JSON.stringify(generated), queuedR08Clips = [];
r08Scene.cache = { json: { exists: () => true, get: () => generated } };
r08Scene.textures.exists = () => false;
r08Scene.load = Object.assign(new Events(), { json() {}, spritesheet(key, url, geometry) { queuedR08Clips.push({key, url, geometry}); } });
preloadHubCharacters(r08Scene, r08Gait.r08ActorClip);
r08Scene.load.emit('complete');
assert.equal(r08Scene.load.listenerCount(), 0);
assert.equal(JSON.stringify(generated), originalGeneratedPack, 'The optional R08 adapter cannot modify the shared source manifest');
assert(queuedR08Clips.some(({url, geometry}) => url.startsWith('/hub/characters/r08/') && geometry.endFrame === 7));
const r08Pack = r08Scene.registry.get('world.characters.manifest');
const r08Geometry = new Map(r08Pack.actors.flatMap(actor => Object.values(actor.clips).map(clip => [
  assets.characterTextureKey(clip.assetId), { source: [{width: clip.frameWidth * clip.frameCount, height: clip.frameHeight}], has: () => true, setFilter() {} },
])));
r08Scene.textures.exists = key => r08Geometry.has(key);
r08Scene.textures.get = key => r08Geometry.get(key);
const placementCalls = [], gaitDistances = [];
const r08Layer = new HubCharacterLayer(r08Scene, { ...R08_CHARACTERS,
  placeActor(definition) { placementCalls.push({id: definition.id, role: definition.role}); return R08_CHARACTERS.placeActor(definition); },
  walkFrame(distance) { gaitDistances.push(distance); return R08_CHARACTERS.walkFrame(distance); },
});
const r08Diagnostic = () => r08Scene.registry.get('world.characters.diagnostics');
assert(placementCalls.every(({role}) => role === 'npc'), 'R08 fixed-position filtering must not discard the crowd wardrobe');
assert.equal(r08Diagnostic().characterClass, 'r08-station-actor');
assert.equal(r08Diagnostic().placementProfile, 'r08');
assert.equal(r08Diagnostic().visibleActors, 8, 'R08 retains five fixed NPCs and its three autonomous colleagues');
assert.equal(r08Diagnostic().onlineVisitors, 0);
assert.equal(r08Scene.graphics.length, 0, 'Explicit R08 does not inherit the R09 native shadow graphic');
assert.equal(r08Scene.ellipses.length, r08Scene.images.length - 1, 'Only the perched bird omits the R08 ground shadow');
const r08ObserverDefinition = r08Pack.actors.find(({id}) => id === 'character.r01.observer');
assert.equal(r08ObserverDefinition.clips.walk.frameCount, 8);
const r08Observer = r08Scene.images.find(({key}) => key === assets.characterTextureKey(r08ObserverDefinition.clips.walk.assetId));
assert.deepEqual([r08Observer.x, r08Observer.y], [636, 432]);
assert.equal(r08Observer.depth, 432, 'R08 uses its own doubled source-space depth, not R09 depth bands');
const r08Frames = new Set();
for (let frame = 0; frame < 200; frame++) {
  r08Layer.update(100); r08Frames.add(r08Observer.frame);
  assert(r08Observer.x >= 630 && r08Observer.x <= 694 && r08Observer.y === 432);
  assert(r08Scene.images.filter(({visible}) => visible).every(image => image.depth === image.y));
  assert(r08Scene.ellipses.filter(({visible}) => visible).every(shadow => shadow.depth === shadow.y - .25
    && r08Scene.images.some(image => image.visible && image.x === shadow.x && image.y === shadow.y)), 'Each R08 shadow follows a visible actor below its own feet');
}
assert.equal(r08Frames.size, 8, 'All eight adapted walk cels survive the merged character layer');
assert(gaitDistances.some(distance => distance > 0), 'The actual layer calls the distance-based gait selector');
worldBridge.emit('server:station_presence', 99);
assert.equal(r08Diagnostic().visibleActors, 14); assert.equal(r08Diagnostic().onlineVisitors, 6);
assert.equal(r08Scene.ellipses.filter(({visible}) => visible).length, 13);
r08Scene.events.emit('ui:preferences', {lowPower: true});
assert.equal(r08Diagnostic().onlineVisitors, 3);
for (let frame = 0; frame < 3; frame++) r08Layer.update(100);
const lowPositions = r08Scene.images.map(({x,y}) => [x,y]);
for (let frame = 0; frame < 10; frame++) r08Layer.update(100);
assert.deepEqual(r08Scene.images.map(({x,y}) => [x,y]), lowPositions, 'R08 low-power placement keeps its patrol and crowd still');
r08Scene.events.emit('ui:preferences', {reducedMotion: true});
const r08Still = r08Scene.images.map(({x,y,key,frame}) => [x,y,key,frame]);
r08Layer.update(100);
assert.deepEqual(r08Scene.images.map(({x,y,key,frame}) => [x,y,key,frame]), r08Still);
r08Layer.destroy();
assert(r08Scene.images.every(({destroyed}) => destroyed));
assert(r08Scene.ellipses.every(({destroyCalls}) => destroyCalls === 1));
assert.equal(r08Scene.events.listenerCount(), 0); assert.equal(r08Scene.scale.listenerCount(), 0);
assert.equal(JSON.stringify(productionPack), unchangedPack, 'Using the R08 adapter leaves the accepted R09 source pack intact');
const afterR08Scene = makeScene();
afterR08Scene.registry.set('world.characters.manifest', r09Pack);
afterR08Scene.textures.get = key => r09Geometry.get(key);
const afterR08Layer = new HubCharacterLayer(afterR08Scene, {profile: 'r09'});
assert.equal(afterR08Scene.registry.get('world.characters.diagnostics').actors.find(({id}) => id === 'character.r01.observer').frames, 16);
assert.equal(afterR08Scene.ellipses.length, 0); assert.equal(afterR08Scene.graphics.length, 1);
assert(afterR08Scene.images.every(image => image.depth < 32 && !image.key.includes('.r08.')), 'Returning to R09 restores its native wardrobe, gait and foreground ordering');
afterR08Layer.destroy();

// Verify actual clip keys and contact positions over two live changes of
// weather. The half already underway must finish before switching takes.
const plaza = makeScene();
plaza.registry.set('world.characters.manifest', r09Pack);
plaza.textures.get = key => r09Geometry.get(key);
const people = new HubCharacterLayer(plaza, { profile: 'r09' });
const byX = x => plaza.images.find(image => image.x === x && image.visible);
const patrol = byX(121), archive = byX(285), pair = [byX(344), byX(357)];
const patrolStops = [new Set(), new Set(), new Set()];
const frontalTurns = [new Set(), new Set(), new Set()];
const writing = new Set(), gestures = [new Set(), new Set()];
let lastStep, lastState, stop = -1, wet = false, splashes = 0;
for (let tick = 0; tick < 1360; tick++) {
  people.update(1000 / 60);
  writing.add(archive.frame);
  const speaking = pair.filter(image => image.key.endsWith('.talk'));
  assert.ok(speaking.length <= 1);
  for (const image of speaking) gestures[pair.indexOf(image)].add(image.frame);
  const resting = patrol.key.endsWith('.idle');
  const strips = plaza.graphics[0].rectangles;
  const bootX = strips[2].x + strips[2].width / 2;
  if (resting) {
    if (lastState !== patrol.key) stop++;
    patrolStops[stop].add(patrol.frame);
    if (patrol.frame === (stop === 1 ? 24 : 10)) frontalTurns[stop].add(patrol.flipX);
    assert.equal(patrol.frame >= 12, stop === 1, 'Wait for the next stop before reacting to the change of weather');
    if ((stop === 0 && patrol.frame === 3) || (stop === 1 && patrol.frame === 18)) {
      wet = stop === 0;
      people.applyLighting({ ambient: 0xd0daff, rain: wet, wetSteps: wet });
    }
    lastStep = undefined;
  } else {
    if (lastStep && patrol.frame % 8 !== 0) assert.equal(bootX, lastStep.x, 'The dark contact stays anchored through stance');
    lastStep = { x: bootX };
    if (wet && patrol.frame % 8 < 4) {
      assert.equal(strips.length, 14);
      assert.equal((strips[3].x + strips[4].x) / 2, bootX, 'Water splashes around the planted shoe');
      splashes++;
    } else assert.equal(strips.length, 12);
  }
  lastState = patrol.key;
}
assert.deepEqual(patrolStops.map(s => s.size), [12, 14, 12]);
assert.deepEqual(frontalTurns.map(s => s.size), [2, 2, 2], 'Mirror the book only while it is held at the centre of the chest');
assert.deepEqual(gestures.map(s => s.size), [8, 8]);
assert.equal(writing.size, 20);
assert.ok(splashes > 0);
const focus = buildingId => worldBridge.emit('ui:focus_building', { buildingId });
focus('archive');
people.update(80);
focus(null);
people.update(90);
assert.ok(archive.key.endsWith('.idle'), 'A brief pointer transit does not interrupt the archivist');
focus('archive');
const greeting = new Set();
for (let tick = 0; tick < 100; tick++) {
  people.update(20);
  if (archive.key.endsWith('.talk')) greeting.add(archive.frame);
}
assert.equal(greeting.size, 8);
assert.ok(archive.key.endsWith('.idle'), 'Vera returns to the ledger');
for (let tick = 0; tick < 60; tick++) {
  focus('archive'); people.update(100);
  assert.ok(archive.key.endsWith('.idle'), 'Lingering on the sign does not retrigger the greeting');
}
focus(null);
people.applyLighting({ ambient: 0xffe7c9, lowSun: true });
assert.equal(plaza.graphics[0].rectangles.length, 12 + 3 * 5 + 2, 'Shorter cast on the archive step');
plaza.events.emit('ui:preferences', { reducedMotion: true });
focus('archive');
people.update(100);
people.update(100);
assert.ok(archive.key.endsWith('.idle') && archive.frame === 0);
people.destroy();

const [west, east, , unpaired] = r09Actors.r09CrowdPlan();
assert.equal(courtyard.courtyardDialogue(west, 500, 0, 2).action, 'talk');
assert.equal(courtyard.courtyardDialogue(east, 939, 0, 2).elapsed >= 750, true);
assert.equal(courtyard.courtyardDialogue(east, 940, 0, 2).elapsed, 0, 'Listener responds after 440 ms');
for (let t = 0; t < 21800; t += 20) {
  assert.equal(courtyard.courtyardDialogue(unpaired, t, 2, 2).action, 'idle');
  for (const actor of [west, east]) {
    assert.equal(courtyard.courtyardDialogue(actor, t, 6, 0).elapsed, 0, 'No gestures beyond the crowd budget');
  }
}
console.log('PASS: NPC cadence, pivot, reduced motion, low-power sampling, portrait placement, complete published station staff, bounded online crowd, seated actors, conversational turns, closed routes, fauna and loader/layer cleanup. R09: constant native placement, source-pack preservation, bounded paved routes, resize continuity, ground contact, presence limits and cleanup. R08 integration: clip adapter, retained crowd wardrobe, eight-frame distance gait, raw source depth, foot shadows, population limits, low-power/reduced motion and isolation from R09.');
