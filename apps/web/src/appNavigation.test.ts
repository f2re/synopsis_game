import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveReturnPath, characterReturnPath, pageReturnPath, returnLabel, safeReturnPath, screenSurface } from './appNavigation.ts';

test('R08 is an explicit silent preview and normal station routes retain their atmosphere', () => {
  assert.equal(screenSurface('/art/r08'), 'silent');
  assert.equal(screenSurface('/'), 'campus');
  assert.equal(screenSurface('/campus'), 'campus');
  assert.equal(screenSurface('/archive'), 'library');
  assert.equal(screenSurface('/profile/avatar'), 'library');
  assert.equal(safeReturnPath('/art/r08'), '/art/r08');
});

test('the first level is a study surface and character return is limited to its exact route', () => {
  assert.equal(screenSurface('/level-one'), 'study');
  assert.equal(characterReturnPath('section=appearance&returnTo=/level-one'), '/level-one');
  assert.equal(characterReturnPath('returnTo=%2Flevel-one'), '/level-one');
  for (const search of ['', 'returnTo=/admin', 'returnTo=https://example.com', 'returnTo=//example.com', 'returnTo=/level-one/../admin', 'returnTo=/shift']) assert.equal(characterReturnPath(search), '/');
  assert.equal(safeReturnPath('/level-one'), '/', 'The generic reading return does not begin accepting active game routes.');
});

test('only exact R08 preview destinations are accepted by the existing reading room', () => {
  assert.equal(archiveReturnPath('returnTo=/art/r08'), '/art/r08');
  assert.equal(archiveReturnPath('returnTo=%2Fart%2Fr08'), '/art/r08');
  assert.equal(archiveReturnPath('returnTo=%2F%3FstationArt%3Dr08'), '/?stationArt=r08');
  for (const search of ['', 'returnTo=/admin', 'returnTo=https://example.com', 'returnTo=//example.com', 'returnTo=/art/r08/../admin']) {
    assert.equal(archiveReturnPath(search), '/');
  }
  assert.equal(safeReturnPath('https://example.com/art/r08'), '/');
});

test('reading returns preserve the actual page, its query and the chosen station view', () => {
  const archive = '/archive?returnTo=%2F%3FstationArt%3Dr08';
  assert.equal(pageReturnPath('/settings', '/help'), '/help');
  assert.equal(pageReturnPath('/help', archive), archive);
  assert.equal(pageReturnPath('/library?q=Td', archive), archive);
  assert.equal(pageReturnPath(archive, null), '/?stationArt=r08');
  assert.equal(pageReturnPath('/archive', '/?stationArt=r09&time=day'), '/?stationArt=r09&time=day');
  assert.equal(pageReturnPath('/help', '/campus'), '/campus');
  assert.equal(pageReturnPath('/library', '/library?q=Td'), '/');
  assert.equal(pageReturnPath('/settings', null), '/');
});

test('rewards remember their entry point without authorizing returnTo parameters', () => {
  const editor = '/profile/avatar?section=appearance&returnTo=/level-one';
  assert.equal(pageReturnPath('/rewards', editor), editor);
  assert.equal(returnLabel(editor), 'К персонажу');
  assert.equal(pageReturnPath(editor, null), '/level-one');
  assert.equal(pageReturnPath('/rewards', '/level-one'), '/level-one');
  assert.equal(returnLabel('/level-one'), 'К уровню');
  assert.equal(pageReturnPath('/profile/avatar?section=badges', '/rewards'), '/rewards');
  assert.equal(returnLabel('/rewards'), 'К наградам');
  assert.equal(pageReturnPath('/rewards?returnTo=/level-one', null), '/');
  assert.equal(returnLabel('/?stationArt=r09'), 'На станцию');
});

test('direct links and unrelated screens have a safe fallback instead of a history loop', () => {
  for (const previous of [null, undefined, {}, '/admin', '/shift', '/blitz', '//example.com', '/profile/avatar/../admin', '/exit']) {
    for (const page of ['/rewards', '/profile/avatar', '/archive', '/help', '/library', '/settings', '/level-one']) {
      assert.equal(pageReturnPath(page, previous), '/');
    }
  }
  for (const previous of ['/level-one', '/profile/avatar', '/rewards']) {
    assert.equal(pageReturnPath('/library', previous), '/');
    assert.equal(pageReturnPath('/settings', previous), '/');
  }
  assert.equal(pageReturnPath('/rewards', '/rewards'), '/');
  assert.equal(pageReturnPath('/level-one', '/profile/avatar'), '/');
});

test('the collection can return only to an exact saved report without opening a new shift', () => {
  const receipt = '/shift?result=5e23aae0-ae31-45c4-a8d3-804d53f2c197';
  for (const dest of ['/rewards', '/profile/avatar?section=badges']) {
    assert.equal(pageReturnPath(dest, receipt), receipt);
    for (const invalid of ['/shift', '/shift?result=', '/shift?result=x', receipt + '&extra=1', '/shift?result=/admin']) {
      assert.equal(pageReturnPath(dest, invalid), '/');
    }
  }
  assert.equal(returnLabel(receipt), 'К итогам смены');
  assert.equal(pageReturnPath('/profile/avatar', receipt), '/');
  assert.equal(pageReturnPath('/library', receipt), '/');
});
