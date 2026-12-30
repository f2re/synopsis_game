'use strict';
const assert = require('node:assert/strict');
const { login } = require('./test_saved_portrait_browser.cjs');

// Use the same isolated server as the other station tests. No network stubs.
module.exports = async ({ base, browser, fixture, waitForCampus, report, capture }) => {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push({ scenario: 'six', message: error.message }));
  const dock = name => page.locator('.sunset-nav button').filter({ hasText: name });
  const shot = async name => {
    for (const [width, height] of [[1366, 768], [390, 844], [844, 390]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(250);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (name === 'station') {
        const controls = await require('./test_station_ui_browser.cjs').controlGeometry(page, '.hub-topbar button, .hub-dock button');
        assert.equal(await page.locator('.sunset-plane .sign').count(), 6);
        assert.ok(controls.length >= 12);
        for (const c of controls) assert.ok(c.hit && !c.clipped && c.width >= 44 && c.height >= 44, JSON.stringify(c));
      }
      await capture(page, 'six-' + name + '-' + width);
    }
    await page.setViewportSize({ width: 1366, height: 768 });
  };
  try {
    await login(page, base, fixture, fixture.users[0]);
    await waitForCampus(page);
    await shot('station');
    for (const [label, mode] of [['Дуэль', 'duel'], ['Турнир', 'tournament']]) {
      await dock(label).press('Enter');
      await page.waitForURL(base + '/' + mode);
      await page.setViewportSize({ width: 568, height: 320 });
      await page.locator('.ap-main:enabled').click();
      const first = page.locator('.ap-board button').first();
      await first.waitFor();
      const checkRound = async () => {
        await page.locator('.ap-board button:enabled').first().waitFor();
        for (const selector of ['.ap-clock', '.ap-question', '.ap-board', '.ap-main']) {
          const box = await page.locator(selector).boundingBox();
          assert.ok(box && box.y >= 0 && box.y + box.height <= page.viewportSize().height + 1,
            mode + ' ' + selector + ' outside the viewport: ' + JSON.stringify(box));
        }
      };
      await checkRound();
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: 'Продолжить раунд' }).click();
      await shot(mode);
      await first.press('Space');
      await page.locator('.ap-main').press('Enter');
      await page.locator('.ap-correct').waitFor();
      await page.reload();
      await page.locator('.ap-correct').waitFor();
      await page.setViewportSize({ width: 640, height: 360 });
      await page.getByRole('button', { name: 'Следующий раунд' }).click();
      await checkRound();
      await page.getByRole('button', { name: 'На станцию', exact: true }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'На станцию', exact: true }).click();
      await page.setViewportSize({ width: 1366, height: 768 });
      await waitForCampus(page);
    }
    await dock('Инвентарь').click();
    await page.locator('.inventory-item').first().waitFor();
    await shot('inventory');
    await page.goBack();
    await waitForCampus(page);
    await page.locator('.hub-rewards-button').click();
    await page.locator('.reward-card').first().waitFor();
    await shot('progress');
    await page.goBack();
    await waitForCampus(page);
    await dock('Блиц').click();
    await page.locator('.blitz-card').first().waitFor();
    await shot('blitz');
    report.cases.push({ name: 'station-six-screens', viewports: 3 });
  } finally { await context.close(); }
};
