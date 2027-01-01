/** Actual pointer/keyboard checks for the station UI. Uses the production app. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

async function assertDefaultStationProfile(page) {
  const canonicalManifestPath = 'packages/world-engine/src/assets/hub/r09-manifest.json';
  const { review } = JSON.parse(fs.readFileSync(canonicalManifestPath, 'utf8'));
  assert.equal(typeof review.productionReady, 'boolean', 'Canonical station promotion is an explicit boolean');
  assert.equal(new URL(page.url()).searchParams.has('stationArt'), false, 'Default station checks use an ordinary route without an artwork override');
  const expectedStationArt = review.productionReady ? 'r09' : 'r01';
  const stationArt = await page.locator('.world-canvas-host > div[data-scene="hub"]').evaluate(node => node.dataset.station ? JSON.parse(node.dataset.station).stationArt : 'r01');
  assert.equal(stationArt, expectedStationArt, 'The ordinary route loads the profile selected by canonical productionReady');
  return { stationArt, expectedStationArt, canonicalManifestPath, productionReady: review.productionReady };
}

async function controlGeometry(page, selector) {
  return page.locator(selector).evaluateAll(nodes => nodes.flatMap(node => {
    const b = node.getBoundingClientRect(), s = getComputedStyle(node);
    if (!b.width || !b.height || s.visibility === 'hidden' || b.bottom <= 0 || b.top >= innerHeight) return [];
    const points = [[.5, .5], [.15, .2], [.85, .2], [.15, .8], [.85, .8]];
    return [{ name: node.getAttribute('aria-label') || node.textContent.trim(), width: b.width, height: b.height,
      clipped: b.left < 0 || b.right > innerWidth || b.top < 0 || b.bottom > innerHeight,
      hit: points.every(([x, y]) => { const target = document.elementFromPoint(b.left + b.width * x, b.top + b.height * y); return target === node || node.contains(target); }),
      borderImage: s.borderImageSource, disabled: node.disabled }];
  }));
}

async function checkDesktopHUD(page) {
  const issues = await page.evaluate(async () => {
    await document.fonts.ready;
    const failures = [];
    const icons = document.querySelectorAll('.hub-topbar img.pixel-icon, .hub-dock img.pixel-icon');
    for (const icon of icons) {
      await icon.decode();
      const bounds = icon.getBoundingClientRect();
      if (bounds.width !== icon.naturalWidth || bounds.height !== icon.naturalHeight) {
        failures.push(`${icon.src}: ${icon.naturalWidth}px drawn at ${bounds.width}px`);
      }
    }
    const labels = document.querySelectorAll('.hub-topbar :is(strong, small, .hub-login), .hub-dock :is(strong, small), .station-sign__face');
    for (const label of labels) {
      if (!label.clientHeight) continue;
      const font = getComputedStyle(label).fontSize;
      if (font !== '16px' && font !== '32px') failures.push(`${label.textContent}: font ${font}`);
      if (label.scrollWidth > label.clientWidth + 1) failures.push(`${label.textContent}: label overflows`);
      if (label.matches('.station-sign__face') && label.offsetWidth > label.parentElement.clientWidth) {
        failures.push(`${label.textContent}: sign exceeds its hit strip`);
      }
    }
    // The frame is an independent element behind the clickable button.
    const plate = document.querySelector('.hub-dock__plate');
    if (getComputedStyle(plate).borderImageSource !== 'none') failures.push('Stretched primary frame');
    return failures;
  });
  assert.deepEqual(issues, [], 'Desktop instruments use native icon and glyph sizes');
}

async function checkDialog(page, viewport, report, capture, name) {
  const dialog = page.locator('.hub-dialog[open]');
  await dialog.waitFor();
  const geometry = await controlGeometry(page, '.hub-dialog[open] .hub-dialog__close');
  assert.equal(geometry.length, 1);
  assert.ok(geometry[0].hit && !geometry[0].clipped, `${name}: close remains reachable`);
  assert.ok(geometry[0].width >= 44 && geometry[0].height >= 44, `${name}: close target >= 44px`);
  const body = dialog.locator('.hub-dialog__body');
  const scroll = await body.evaluate(node => ({ height: node.clientHeight, total: node.scrollHeight, top: node.scrollTop }));
  const closeBefore = await dialog.locator('.hub-dialog__close').boundingBox();
  await require('./test_all_screens_browser.cjs').exerciseScrollbar(page, dialog.locator('.pixel-scroll-area').first(), report, `${name}-scroll-${viewport.width}`);
  assert.deepEqual(await dialog.locator('.hub-dialog__close').boundingBox(), closeBefore, 'Scroll keeps the header/close in place');
  await capture(page, `${name}-${viewport.width}`);
  if (scroll.total > scroll.height + 2) {
    const rail = dialog.locator('[role="scrollbar"][aria-orientation="vertical"]');
    await rail.focus(); await rail.press('End');
    await capture(page, `${name}-scrolled-${viewport.width}`);
    await rail.press('Home');
  }
  await dialog.locator('.hub-dialog__close').focus();
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.evaluate(() => document.querySelector('.hub-dialog[open]').contains(document.activeElement)), 'Modal keeps keyboard focus');
  await page.keyboard.press('Tab');
  assert.ok(await dialog.locator('.hub-dialog__close').evaluate(node => node === document.activeElement && node.matches(':focus-visible')), 'Tab completes the modal cycle with a visible focus');
  await capture(page, `${name}-keyboard-focus-${viewport.width}`);
  report.cases.push({ name: `${name}-controls-${viewport.width}`, geometry, scroll, wheelAndThumb: scroll.total > scroll.height + 2 });
}

async function checkStationUI({ page, base, viewport, report, capture, waitForCampus }) {
  const stationSelection = await assertDefaultStationProfile(page);
  if (viewport.width >= 1024 && viewport.height >= 560) await checkDesktopHUD(page);
  const controls = await controlGeometry(page, '.hub-topbar button, .hub-dock button');
  assert.ok(controls.length >= 7, 'Inspect all visible main controls');
  for (const c of controls) {
    assert.ok(c.width >= 44 && c.height >= 44, `${c.name}: target ${c.width}×${c.height}`);
    assert.equal(c.clipped, false, `${c.name}: control inside viewport`);
    assert.equal(c.hit, true, `${c.name}: five pointer samples reach the control`);
    assert.equal(c.borderImage, 'none', `${c.name}: no stretched raster frame`);
  }
  const audio = page.locator('.hub-sound');
  assert.equal(await audio.getAttribute('aria-pressed'), 'false');
  await audio.click();
  assert.equal(await audio.getAttribute('aria-label'), 'Выключить звук');
  assert.equal(await audio.getAttribute('aria-pressed'), 'true');
  await audio.press('Space');
  assert.equal(await audio.getAttribute('aria-label'), 'Включить звук');
  assert.equal(await audio.getAttribute('aria-pressed'), 'false');
  report.cases.push({ name: `station-sound-pointer-keyboard-${viewport.width}` });
  const visibleText = await page.locator('body').innerText();
  assert.doesNotMatch(visibleText, /кампус|эмуляци|симуляци|художественный закат|не фактическ/iu);
  const profile = page.locator('.hub-profile-button');
  const entrance = page.locator('[data-building-id="codepost"]');
  await entrance.hover();
  await page.waitForFunction(() => document.querySelector('.world-canvas-host > div').dataset.focusedBuilding === 'codepost');
  await capture(page, `ui-building-hover-${viewport.width}`);
  const before = await profile.boundingBox();
  await profile.hover();
  await page.waitForFunction(() => !document.querySelector('.world-canvas-host > div').dataset.focusedBuilding);
  await capture(page, `ui-topbar-hover-${viewport.width}`);
  const box = await profile.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await capture(page, `ui-topbar-pressed-${viewport.width}`);
  assert.deepEqual(await profile.boundingBox(), before, 'Press feedback does not move the hit area');
  await page.mouse.up();
  await checkDialog(page, viewport, report, capture, 'ui-profile');
  await page.getByRole('button', { name: 'Закрыть окно', exact: true }).click();
  assert.ok(await profile.evaluate(node => node === document.activeElement), 'Close returns focus to profile');

  const route = page.locator('.hub-dock__route');
  await route.hover(); await capture(page, `ui-dock-hover-${viewport.width}`);
  await route.focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab');
  assert.ok(await route.evaluate(node => node === document.activeElement && node.matches(':focus-visible')), 'Keyboard focus is visible on the real control');
  await capture(page, `ui-keyboard-focus-${viewport.width}`);
  await page.keyboard.press('Enter');
  await checkDialog(page, viewport, report, capture, 'ui-route');
  const routeText = await page.locator('.hub-route-card > span').evaluateAll(nodes => nodes.map(node => ({ text: node.textContent, width: node.clientWidth, scrollWidth: node.scrollWidth })));
  for (const text of routeText) assert.ok(text.scrollWidth <= text.width + 1, `Route text stays in its column: ${text.text}`);
  await page.keyboard.press('Escape');
  assert.ok(await route.evaluate(node => node === document.activeElement), 'Escape restores route opener');
  await route.click();
  await page.mouse.click(2, viewport.height / 2);
  await page.locator('.hub-dialog[open]').waitFor({ state: 'hidden' });
  assert.ok(await route.evaluate(node => node === document.activeElement), 'Backdrop restores route opener');

  await page.getByRole('button', { name: 'Журнал занятий', exact: true }).click();
  await checkDialog(page, viewport, report, capture, 'ui-journal-guest');
  assert.equal(await page.locator('.synoptic-duty-ticker').count(), 0, 'Journal does not show an invented dispatch feed');
  await page.keyboard.press('Escape');
  const clock = page.locator('time.station-time');
  if (await clock.isVisible()) assert.match(await clock.innerText(), /UTC/);
  await page.locator('.hub-login').click();
  await page.getByRole('dialog', { name: 'Вход в учебную группу', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('.hub-login').evaluate(node => document.activeElement === node), 'Guest login restores focus');

  const signs = page.locator('.station-sign');
  if (stationSelection.stationArt === 'r09') {
    const geometry = await controlGeometry(page, '.station-sign');
    assert.ok(geometry.length > 0, 'A visible station sign opens a real destination');
    for (const sign of geometry) {
      assert.ok(sign.hit && !sign.clipped && sign.width >= 44 && sign.height >= 44, JSON.stringify(sign));
    }
    if (viewport.width === 1366 || viewport.width === 844) {
      assert.equal(await signs.count(), 6, 'The six facade signs survive a short landscape crop');
      assert.equal(await page.locator('.station-sign[data-compact="true"]').count(), 0);
      await page.locator('[data-facade-id="archive"] .station-sign').click();
      await page.getByRole('dialog', { name: 'Архив наблюдений', exact: true }).waitFor();
      await page.keyboard.press('Escape');
    }
    await page.locator('[data-facade-id="codepost"] .station-sign').click();
    await page.getByRole('dialog', { name: 'Кодовый пост', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    report.cases.push({ name: 'station-facades-' + viewport.width, geometry });
  }

  await page.locator('.hub-dock__profile').click();
  await page.waitForURL(url => url.pathname === '/profile/avatar');
  assert.equal(new URL(page.url()).pathname, '/profile/avatar', 'The character action preserves its destination through login');
  await page.getByLabel('Группа', { exact: true }).waitFor();
  const avatarLength = await page.evaluate(() => history.length);
  await page.getByText('26063 · Персонаж', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Продолжить как наблюдатель', exact: true }).click();
  await waitForCampus(page);
  assert.equal(await page.evaluate(() => history.length), avatarLength, 'Cancelling sign-in adds no extra history entry');
  await page.locator('.hub-rewards-button').click();
  await page.getByText('26063 · Награды', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await waitForCampus(page);
  await page.locator('.hub-dock__guide').click();
  await page.getByRole('heading', { name: 'Помощь и управление' }).waitFor();
  await page.goBack(); await waitForCampus(page);
  await page.getByRole('button', { name: 'Настройки', exact: true }).click();
  await page.getByRole('heading', { name: 'Настройки', exact: true }).waitFor();
  const preview = page.getByRole('button', { name: 'Послушать сигнал', exact: true });
  assert.equal(await preview.isDisabled(), true, 'Muted sound has a real disabled preview');
  await page.getByRole('button', { name: /Назад/ }).first().click(); await waitForCampus(page);
  await page.locator('.hub-dock__primary').click();
  await page.getByRole('dialog', { name: 'Вход в учебную группу' }).waitFor();
  await capture(page, `ui-start-login-${viewport.width}`);
  await page.keyboard.press('Escape');

  // Hit a building through the DOM interaction target used by mouse and keyboard.
  const building = page.locator('[data-building-id="codepost"]');
  if (await building.isVisible()) {
    await building.click();
    await page.getByRole('dialog', { name: 'Кодовый пост' }).waitFor();
    await capture(page, `ui-building-${viewport.width}`);
    await page.keyboard.press('Escape');
  }
  assert.equal(await page.locator('dialog[open]').count(), 0, 'No invisible modal remains after closing');
  assert.equal(await page.locator('canvas').count(), 1, 'One world after repeated actions');
  assert.equal(new URL(page.url()).pathname, '/', 'Navigation returns to the main station');
  report.cases.push({ name: `ui-real-input-${viewport.width}`, ...stationSelection, controls, pointerForced: false, keyboardActivation: true });
}

async function checkWorldLoading({ base, browser, report, capture, waitForCampus }) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  await context.addInitScript(() => localStorage.setItem('synopsis_26063_settings', JSON.stringify({ soundEnabled: false, lowPower: true })));
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push({ scenario: 'world-load', message: error.message }));
  // Probe the real selected scene first. This remains meaningful both during
  // R09 opt-in review and after promotion, without aborting an unused R01 PNG.
  const requested = new Set();
  page.on('request', request => requested.add(new URL(request.url()).pathname));
  await page.goto(base); await waitForCampus(page);
  const stationSelection = await assertDefaultStationProfile(page);
  const profile = stationSelection.stationArt;
  const manifestPath = profile === 'r09' ? 'packages/world-engine/src/assets/hub/r09-manifest.json' : 'packages/world-engine/src/assets/hub/r01-approval.json';
  const { assets } = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const panorama = await page.locator('.world-canvas-host > div[data-scene="hub"]').evaluate(node =>
    node.dataset.station && JSON.parse(node.dataset.station).panorama);
  // R14 bundles the three lighting plates with content hashes. Probe the real
  // required sunset plate even on a daytime run, not a retired R09 facade.
  const texture = panorama === 'r14' ? [...requested].find(url => /\/01_hub-[^/]+\.webp$/.test(url))
    : (assets.find(asset => asset.role === 'architecture-ground') || assets[0]).url;
  if (panorama === 'r14') {
    for (const name of ['01_day', '01_night', 'guide']) {
      assert.ok([...requested].some(url => url.includes('/' + name + '-') && url.endsWith('.webp')), name);
    }
    assert.ok(!requested.has(assets.find(asset => asset.role === 'architecture-ground').url));
  }
  assert.ok(requested.has(texture), 'The loading failure targets a required texture requested by the actual selected scene');
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const delayed = async route => { await held; await route.continue(); };
  await page.route('**' + texture, delayed);
  // This required texture also paints the arrival screen. Firefox waits for
  // CSS images before window.load, which is deliberately blocked until release.
  await page.goto(base, { waitUntil: 'domcontentloaded' });
  await page.locator('.hub-screen[data-world-state="loading"]').waitFor();
  await page.getByRole('heading', { name: 'Открываем станцию…', exact: true }).waitFor();
  await page.locator('.hub-dock__route').click();
  await page.getByRole('dialog', { name: 'На станции', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await capture(page, 'ui-world-loading');
  release(); await page.waitForLoadState('load'); await waitForCampus(page); await page.unroute('**' + texture, delayed);

  const failed = route => route.abort('failed');
  await page.route('**' + texture, failed);
  await page.reload();
  await page.locator('.hub-screen[data-world-state="error"]').waitFor({ timeout: 30_000 });
  await page.getByRole('heading', { name: 'Не удалось открыть вид станции', exact: true }).waitFor();
  await capture(page, 'ui-world-load-failed');
  await page.locator('.hub-dock__archive').click();
  await page.getByRole('heading', { name: 'Библиотека синоптика' }).waitFor();
  await page.getByRole('button', { name: /Назад/ }).first().click();
  await page.locator('.hub-screen[data-world-state="error"]').waitFor({ timeout: 30_000 });
  await page.unroute('**' + texture, failed);
  await page.getByRole('button', { name: 'Перезагрузить страницу', exact: true }).click();
  await waitForCampus(page);
  await capture(page, 'ui-world-load-recovered');
  report.cases.push({ name: 'world-load-recovery', ...stationSelection, manifestPath, heldRealTexture: texture, failedRequest: 'abort', navigationWhileLoading: true, navigationAfterFailure: true, retryRealAsset: true });
  await context.close();

  const retina = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  await retina.addInitScript(() => localStorage.setItem('synopsis_26063_settings', JSON.stringify({ soundEnabled: false, lowPower: true })));
  const compact = await retina.newPage();
  compact.on('pageerror', error => report.errors.push({ scenario: 'retina', message: error.message }));
  await compact.goto(base); await waitForCampus(compact);
  await capture(compact, 'ui-home-390-dpr2');
  await compact.getByRole('button', { name: 'Журнал занятий', exact: true }).click();
  await capture(compact, 'ui-journal-390-dpr2');
  await retina.close();
}

module.exports = { checkStationUI, checkWorldLoading, controlGeometry };
