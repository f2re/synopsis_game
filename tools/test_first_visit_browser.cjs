/** STATION_SCREEN_PHASES=first-visit node tools/test_station_screens.cjs
 * A fresh public-profile server with a bootstrap administrator and no roster.
 * Access, creation, training and the second login all use the real UI. */
'use strict';
const assert = require('node:assert/strict');
const { completeFirstLevel } = require('./test_rewards_browser.cjs');

async function runFirstVisit({ base, browser, report, capture, waitForCampus, adminCode }) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', error => report.errors.push({ scenario: 'first-visit', message: error.message }));
  const button = name => page.getByRole('button', { name, exact: true });
  const logout = async () => {
    await page.locator('.hub-profile-button').click();
    await button('Выйти из игры').click();
    await page.getByRole('dialog', { name: 'Завершить сеанс?' }).getByRole('button', { name: 'Выйти из игры' }).click();
    await button('Вернуться на станцию').click();
    await waitForCampus(page);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('synopsis.session.token')), null);
  };
  try {
    await page.goto(base);
    await waitForCampus(page);
    await page.locator('.hub-dock__primary').click();
    await button('Обновить список').waitFor();
    await capture(page, 'first-empty');
    await button('Вход для администратора').click();
    await page.getByLabel('Код администратора', { exact: true }).fill(adminCode);
    await button('Войти в панель').click();
    await button('+ Группа').click();
    await page.getByLabel('Название группы').fill('Практикум');
    await button('Продолжить').click();
    await page.getByLabel('ФИО нового учащегося').fill('Анна Ветрова');
    await button('+ Добавить').click();
    await page.getByText('Анна Ветрова', { exact: true }).first().waitFor();
    await button('← На станцию').click();
    await waitForCampus(page);
    await logout();
    report.cases.push({ name: 'create-first-student-from-empty-install' });

    await page.locator('.hub-dock__route').click();
    await page.locator('.hub-lesson').waitFor();
    await capture(page, 'first-activities');
    await page.keyboard.press('Escape');
    await page.locator('.hub-dock__guide').click();
    await button('К первому уровню').waitFor();
    await capture(page, 'first-guide');
    await button('К первому уровню').click();
    await page.getByText('26063 · Первый уровень', { exact: true }).waitFor();
    const initial = page.getByLabel('Задать персональный код (необязательно)', { exact: true });
    await initial.waitFor();
    await capture(page, 'first-login');
    const code = 'Study-72';
    await initial.fill(code);
    await page.locator('.station-login button[type="submit"]').click();
    await button('Начать первый уровень').waitFor();
    await capture(page, 'first-lobby');
    const run = await completeFirstLevel(page);
    await capture(page, 'first-result');
    await button('На станцию').first().click();
    await waitForCampus(page);
    await logout();
    report.cases.push({ name: 'help-to-real-login-and-six-tasks', answers: run.progress.answered });

    await page.setViewportSize({ width: 390, height: 844 });
    await button('Журнал занятий').click();
    await button('Войти в учебную группу').click();
    await page.getByLabel('Персональный код', { exact: true }).fill(code);
    await page.locator('.station-login button[type="submit"]').press('Enter');
    await page.locator('.hub-lesson').getByText('Верно 6 из 6').waitFor();
    await page.locator('.hub-journal__summary dd').first().waitFor();
    assert.equal(await page.locator('.hub-journal__summary dd').first().innerText(), '0');
    await capture(page, 'first-journal-phone');
    await page.locator('.hub-lesson').click();
    await page.getByRole('heading', { name: 'Первый уровень завершён' }).waitFor();
    await page.getByRole('button', { name: /Открыть награды/ }).first().click();
    await page.locator('[data-reward-id="held.pencil"][data-reward-status="earned"]').waitFor();
    report.cases.push({ name: 'journal-login-returns-to-saved-level-and-earned-pencil' });
  } catch (error) {
    await page.screenshot({ path: require('node:path').join(process.env.STATION_SCREEN_EVIDENCE || 'artifacts/cozy-screens-r01', 'first-error.png') }).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}
module.exports = { runFirstVisit };
