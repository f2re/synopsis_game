#!/usr/bin/env node
/* Cross-layer regression: the rendered catalog must save through the real identity contract. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const ts = require('../apps/web/node_modules/typescript');

const repo = path.resolve(__dirname, '..');
function sourceModule(relativePath, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(repo, relativePath), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const module = { exports: {} };
  // Only explicitly provided repository-owned dependencies may be loaded.
  new Function('module', 'exports', 'require', code)(module, module.exports, (name) => {
    assert(Object.prototype.hasOwnProperty.call(dependencies, name), `Unexpected dependency: ${name}`);
    return dependencies[name];
  });
  return module.exports;
}

const ui = sourceModule('apps/web/src/features/avatar/avatarOptions.ts');
const server = sourceModule('apps/server/src/modules/identity/model.ts');
const { AVATAR_OPTIONS, DEFAULT_AVATAR, validateAvatar } = server;
const drafts = sourceModule('apps/web/src/features/avatar/avatarDraft.ts', { './avatarOptions': ui });
const iconManifest = JSON.parse(fs.readFileSync(path.join(repo, 'assets/manifests/wardrobe-icons.json'), 'utf8'));
const registeredIcons = new Map(iconManifest.icons.map((icon) => [icon.id, icon]));
assert.equal(registeredIcons.size, iconManifest.icons.length, 'Registered icon IDs must be unique');
function localIconPath(image, id) {
  assert(typeof image === 'string' && image.startsWith('/assets/items/wardrobe/'), `Non-local image URL: ${id}`);
  const url = new URL(image, 'https://inventory.invalid');
  assert.equal(url.origin, 'https://inventory.invalid', `Non-local image origin: ${id}`);
  assert.equal(url.pathname, `/assets/items/wardrobe/${id}.png`, `Icon path differs from its semantic ID: ${id}`);
  assert.equal(url.hash, '', `Unexpected icon fragment: ${id}`);
  assert.equal(image, url.pathname + url.search, `Non-canonical image path: ${id}`);
  if (url.search) {
    const parameters = [...url.searchParams];
    assert.deepEqual(parameters.map(([key]) => key), ['v'], `Only one icon version query is permitted: ${id}`);
    const version = parameters[0][1];
    assert(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(version), `Invalid icon version: ${id}`);
    assert.equal(url.search, `?v=${version}`, `Non-canonical icon query: ${id}`);
  }
  return url.pathname;
}
let optionCount = 0;
let imageCount = 0;
const allIds = new Set();

assert.deepEqual(ui.CHARACTERS.map(item => item.id), server.CHARACTER_IDS);
assert.deepEqual(validateAvatar(DEFAULT_AVATAR), DEFAULT_AVATAR, 'An older profile retains its original eleven fields');
for (const character of ui.CHARACTERS) {
  assert.equal(ui.characterFor({ ...DEFAULT_AVATAR, hair: character.hair }).id, character.id);
  for (const hair of AVATAR_OPTIONS.hair) {
    const selected = validateAvatar({ ...DEFAULT_AVATAR, characterId: character.id, hair });
    assert.equal(ui.characterFor(selected).id, character.id, 'A haircut must not change identity');
  }
}
assert.deepEqual(Object.keys(ui.OPTIONS).sort(), Object.keys(AVATAR_OPTIONS).sort());
for (const [slot, options] of Object.entries(ui.OPTIONS)) {
  assert.deepEqual(options.map((item) => item.id).sort(), [...AVATAR_OPTIONS[slot]].sort(), `${slot}: UI/server catalog drift`);
  assert.equal(new Set(options.map((item) => item.id)).size, options.length, `${slot}: duplicate options`);
  for (const item of options) {
    assert(!allIds.has(item.id), `Duplicate global semantic ID: ${item.id}`);
    allIds.add(item.id);
    assert.equal(validateAvatar({ ...DEFAULT_AVATAR, [slot]: item.id })[slot], item.id);
    assert(item.name.trim() && item.desc.trim(), `Missing accessible item text: ${item.id}`);
    if (item.image) {
      const icon = registeredIcons.get(item.id);
      assert(icon, `Unregistered inventory artwork: ${item.id}`);
      const imagePath = localIconPath(item.image, item.id);
      const source = fs.readFileSync(path.join(repo, 'assets/source/ui/wardrobe-icons', `${item.id}.png`));
      assert.equal(createHash('sha256').update(source).digest('hex'), icon.sha256, `Icon source differs from its registered checksum: ${item.id}`);
      const file = fs.readFileSync(path.join(repo, 'apps/web/public', imagePath.slice(1)));
      assert.equal(file.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `Not a PNG: ${item.image}`);
      assert.deepEqual([file.readUInt32BE(16), file.readUInt32BE(20)], iconManifest.runtimeSize, `Incorrect icon dimensions: ${item.image}`);
      imageCount++;
    }
    optionCount++;
  }
}
for (const preset of ui.STYLE_PRESETS) validateAvatar({ ...DEFAULT_AVATAR, ...preset.avatar });
for (const slot of ui.EQUIPMENT_SLOTS) {
  assert(AVATAR_OPTIONS[slot.id], `Unknown equipment slot: ${slot.id}`);
  if (slot.empty) assert(AVATAR_OPTIONS[slot.id].includes(slot.empty), `Invalid remove-equipment value: ${slot.id}`);
  const actual = ui.INVENTORY_ITEMS.filter((item) => item.slot === slot.id);
  const expected = ui.OPTIONS[slot.id].filter((item) => item.id !== slot.empty);
  assert.deepEqual(actual.map((item) => item.id).sort(), expected.map((item) => item.id).sort());
  for (const item of actual) assert((item.image || item.iconLabel) && item.category === slot.category, `Missing equipment visual/category: ${item.id}`);
}
const reviewedReplacements = ['headwear.scarf', 'headwear.goggles', 'badge.meteo', 'badge.aerology'];
for (const id of reviewedReplacements) {
  const item = ui.INVENTORY_ITEMS.find((entry) => entry.id === id);
  assert(item.iconLabel && registeredIcons.has(id), `Missing registered artwork or accessible icon label: ${id}`);
  assert.equal(localIconPath(item.image, id), `/assets/items/wardrobe/${id}.png`, `Unreviewed legacy artwork reintroduced: ${id}`);
}
assert.equal(new Set(ui.INVENTORY_ITEMS.map((item) => item.id)).size, ui.INVENTORY_ITEMS.length);
// Browser Back unmounts the editor: recover its cosmetic draft without touching
// another account or silently replacing fields changed on the server meanwhile.
const values = new Map();
const storage = { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
const pinned = { ...DEFAULT_AVATAR, characterId: 'varya' };
assert(drafts.writeAvatarDraft(storage, 'observer-three', DEFAULT_AVATAR, pinned));
const pinnedDraft = drafts.readAvatarDraft(storage, 'observer-three');
assert.deepEqual(pinnedDraft.avatar, pinned);
assert.deepEqual(drafts.mergeAvatarDraft(pinnedDraft, { ...DEFAULT_AVATAR, top: 'top.shirt' }), { ...pinned, top: 'top.shirt' });
assert.deepEqual(drafts.avatarDraftConflicts(pinnedDraft, { ...DEFAULT_AVATAR, characterId: 'lera' }), ['characterId']);
assert.equal(drafts.writeAvatarDraft(storage, 'observer-three', DEFAULT_AVATAR, { ...pinned, characterId: 'unknown' }), false);
assert(drafts.clearAvatarDraft(storage, 'observer-three'));
const outfit = { ...DEFAULT_AVATAR, top: 'top.sweater' };
assert(drafts.writeAvatarDraft(storage, 'observer-one', DEFAULT_AVATAR, outfit));
assert.equal(drafts.readAvatarDraft(storage, 'observer-two'), null);
const recoveredDraft = drafts.readAvatarDraft(storage, 'observer-one');
assert.deepEqual(recoveredDraft.avatar, outfit);
const newerServer = { ...DEFAULT_AVATAR, headwear: 'headwear.cap', top: 'top.field-jacket' };
assert.deepEqual(drafts.mergeAvatarDraft(recoveredDraft, newerServer), { ...newerServer, top: 'top.sweater' });
assert.deepEqual(drafts.avatarDraftConflicts(recoveredDraft, newerServer), ['top']);
assert.deepEqual(drafts.avatarDraftConflicts(recoveredDraft, outfit), []);
assert(drafts.writeAvatarDraft(storage, 'observer-two', DEFAULT_AVATAR, { ...DEFAULT_AVATAR, companion: 'companion.tit' }));
assert(drafts.clearAvatarDraft(storage, 'observer-one'));
assert.equal(drafts.readAvatarDraft(storage, 'observer-one'), null);
assert.equal(drafts.readAvatarDraft(storage, 'observer-two').avatar.companion, 'companion.tit');
assert(drafts.writeAvatarDraft(storage, 'observer-two', DEFAULT_AVATAR, DEFAULT_AVATAR));
assert.equal(drafts.readAvatarDraft(storage, 'observer-two'), null);
const rejectedStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('blocked'); } };
assert.equal(drafts.readAvatarDraft(rejectedStorage, 'observer-one'), null);
assert.equal(drafts.writeAvatarDraft(rejectedStorage, 'observer-one', DEFAULT_AVATAR, outfit), false);
assert.equal(drafts.clearAvatarDraft(rejectedStorage, 'observer-one'), false);
for (const malformed of [
  '{broken',
  JSON.stringify({ version: 2, base: DEFAULT_AVATAR, avatar: outfit }),
  JSON.stringify({ version: 1, base: DEFAULT_AVATAR, avatar: { ...outfit, top: 'top.unknown' } }),
  JSON.stringify({ version: 1, base: DEFAULT_AVATAR, avatar: { ...outfit, rewards: 100 } }),
  JSON.stringify({ version: 1, base: DEFAULT_AVATAR, avatar: {} }),
]) assert.equal(drafts.readAvatarDraft({ ...storage, getItem: () => malformed }, 'observer-one'), null);
assert.equal(drafts.writeAvatarDraft(storage, 'observer-one', DEFAULT_AVATAR, { ...outfit, top: 'top.unknown' }), false);
const result = { catalogParity: true, supportedSlots: Object.keys(AVATAR_OPTIONS).length, supportedValues: optionCount, inventoryItems: ui.INVENTORY_ITEMS.length, validImages: imageCount, validPresets: ui.STYLE_PRESETS.length, draftRecovery: { isolatedAccounts: true, validOptionsOnly: true, newerServerFieldsPreserved: true, explicitConflicts: true, storageFailureSafe: true } };

async function freePort() {
  const listener = net.createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function apiPersistenceCheck() {
  assert(fs.existsSync(path.join(repo, 'apps/server/dist/index.js')), 'Build apps/server before running --api');
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'synopsis-inventory-test-'));
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const rosterPath = path.join(repo, 'config/test-roster.example.json');
  const rosterFixture = JSON.parse(fs.readFileSync(rosterPath, 'utf8'));
  const fixtureUsers = rosterFixture.groups[0].users;
  let child;
  async function start() {
    child = spawn(process.execPath, ['apps/server/dist/index.js'], {
      cwd: repo,
      env: { ...process.env, API_BIND: '127.0.0.1', API_PORT: String(port), SYNOPSIS_BOOTSTRAP_ADMIN_CODE: '', SYNOPSIS_SECURITY_PROFILE: 'trusted', SYNOPSIS_ENABLE_TEST_ROSTER: 'true', SYNOPSIS_TEST_ROSTER_FILE: rosterPath, SYNOPSIS_IDENTITY_STORE: path.join(temp, 'identity.json'), SYNOPSIS_EQUIPMENT_STORE: path.join(temp, 'equipment.json'), SYNOPSIS_PROGRESSION_STORE: path.join(temp, 'progression.json'), SYNOPSIS_ATTEMPT_LOG: path.join(temp, 'attempts.jsonl'), SYNOPSIS_CONTENT_ROOT: path.join(repo, 'content') },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Test API startup timed out')), 15000);
      child.stdout.on('data', (chunk) => { if (String(chunk).includes(base)) { clearTimeout(timer); resolve(); } });
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`Test API exited: ${code}`)); });
    });
  }
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await exited;
  }
  async function request(route, method = 'GET', body, token) {
    const response = await fetch(base + route, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  }
  try {
    await start();
    const roster = (await request(`/api/identity/roster?group=${encodeURIComponent(rosterFixture.groups[0].groupId)}`)).body.users;
    const user = roster.find((entry) => entry.displayName === fixtureUsers[0].displayName);
    const other = roster.find((entry) => entry.displayName === fixtureUsers[1].displayName);
    const login = (await request('/api/identity/login', 'POST', { userId: user.id, code: fixtureUsers[0].code })).body;
    const token = login.token;
    assert(token, 'Normal test-roster login must return a session');
    for (const [slot, options] of Object.entries(ui.OPTIONS)) for (const item of options) {
      const saved = await request('/api/identity/avatar', 'PATCH', { avatar: { ...DEFAULT_AVATAR, [slot]: item.id } }, token);
      assert.equal(saved.status, item.rewardId ? 403 : 200, `API enforces ownership of catalog choice: ${item.id}`);
      if (item.rewardId) assert.equal(saved.body.code, 'reward_locked');
    }
    const hashes = new Set();
    for (const characterId of server.CHARACTER_IDS) {
      const avatar = { ...DEFAULT_AVATAR, characterId };
      const reply = await request('/api/identity/avatar', 'PATCH', { avatar }, token);
      assert.equal(reply.status, 200);
      assert.deepEqual(reply.body.user.avatar, avatar);
      hashes.add(reply.body.user.avatarPortrait.appearanceKey);
    }
    assert.equal(hashes.size, server.CHARACTER_IDS.length, 'The snapshot key includes the selected face');
    for (const characterId of ['unknown', null, {}, 1, ['sasha']]) {
      const reply = await request('/api/identity/avatar', 'PATCH', { avatar: { ...DEFAULT_AVATAR, characterId } }, token);
      assert.equal(reply.status, 400);
      assert.equal(reply.body.code, 'invalid_avatar');
    }
    const outfit = { ...DEFAULT_AVATAR, ...ui.STYLE_PRESETS[1].avatar, skinTone: 'skin.deep', characterId: 'varya' };
    assert.equal((await request('/api/identity/avatar', 'PATCH', { avatar: outfit }, token)).status, 200);
    assert.equal((await request('/api/identity/avatar', 'PATCH', { avatar: { ...outfit, top: 'top.not-in-catalog' } }, token)).status, 400);
    assert.equal((await request('/api/identity/avatar', 'PATCH', { avatar: outfit })).status, 401);
    assert.deepEqual((await request('/api/identity/me', 'GET', undefined, token)).body.user.avatar, outfit);
    await stop();
    await start();
    const freshLogin = await request('/api/identity/login', 'POST', { userId: user.id, code: fixtureUsers[0].code });
    assert.equal(freshLogin.status, 200);
    assert.deepEqual(freshLogin.body.user.avatar, outfit, 'Outfit must survive a real API process restart');
    const otherLogin = await request('/api/identity/login', 'POST', { userId: other.id, code: fixtureUsers[1].code });
    assert.deepEqual(otherLogin.body.user.avatar, DEFAULT_AVATAR, 'Another account must retain its own outfit');
    return { independentFaces: hashes.size, baseCatalogValuesAccepted: true, unearnedRewardsRejected: true, persistedAcrossServerRestart: true, anotherAccountUnchanged: true, invalidIdRejected: true, anonymousSaveRejected: true };
  } finally { await stop(); fs.rmSync(temp, { recursive: true, force: true }); }
}

(async () => {
  if (process.argv.includes('--api')) result.api = await apiPersistenceCheck();
  console.log(JSON.stringify(result, null, 2));
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
