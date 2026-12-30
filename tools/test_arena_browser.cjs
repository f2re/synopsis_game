/** Four independent authenticated browser contexts, isolated fixture server and
 * its own timer. No API replacements or direct writes to a match journal. */
'use strict';
const assert = require('node:assert/strict');

const button = (page, name) => page.getByRole('button', { name, exact: true });
const visible = (page, selector) => page.locator(selector).first().waitFor({ state: 'visible' });

async function open(page, base, fixture, index) {
  const selected = fixture.users[index];
  await page.goto(base + (index < 2 ? '/duel' : '/cup'));
  await page.getByLabel('Группа', { exact: true }).selectOption({ label: fixture.groupId });
  await page.getByLabel('Пользователь', { exact: true }).selectOption({ label: selected.displayName });
  await page.getByLabel('Персональный код', { exact: true }).fill(selected.code);
  await button(page, 'Войти').click();
  await visible(page, '.arena-score');
  if (await page.locator('.arena-results').isVisible()) await page.locator('.arena-body > .arena-gold').click();
  if (await page.locator('.arena-wait, .arena-round').isVisible()) {
    await button(page, '← На станцию').click();
    await page.getByRole('dialog').getByRole('button', { name: /^(Покинуть комнату|Сдаться)$/ }).click();
    await page.waitForURL(base + '/');
    await page.goto(base + (index < 2 ? '/duel' : '/cup'));
  }
  await visible(page, '.arena-entry');
}

async function move(page, name) {
  const pending = page.waitForResponse(response => new URL(response.url()).pathname === '/api/arena' &&
    response.request().method() === 'POST');
  await button(page, name).click();
  const reply = await pending;
  assert.equal(reply.status(), 200, name);
  return (await reply.json()).room;
}

async function join(pages, cup) {
  await move(pages[0], cup ? 'Создать турнир' : 'Создать дуэль');
  const code = await pages[0].locator('.arena-invite strong').innerText();
  assert.match(code, /^[A-Z0-9]{6}$/);
  if (!cup) {
    // A waiting-room confirmation cannot become a forfeit when the opponent joins.
    await button(pages[0], '← На станцию').click();
    await button(pages[0], 'Покинуть комнату').waitFor();
  }
  for (const page of pages.slice(1)) {
    await page.getByLabel('Код игры').fill(code.toLowerCase());
    const room = await move(page, 'Войти по коду');
    assert.equal(room.code, code);
  }
  await Promise.all(pages.map(page => visible(page, '.arena-round')));
  await pages[0].getByRole('dialog').waitFor({ state: 'hidden' });
}

// Use the visible KN-01 choices. On the next two rounds both players enter
// the same out-of-range answer so a random option order cannot change the fixture winner.
async function answer(page, correctOption) {
  const submit = button(page, 'Отправить ответ');
  await submit.waitFor({ state: 'visible' });
  assert.equal(await submit.isDisabled(), true, 'No accidental submission of an empty draft');
  if (correctOption !== undefined) {
    const options = page.locator('.arena-options label');
    const target = await options.filter({ hasText: correctOption }).count();
    assert.ok(target >= 1);
    await options.filter({ hasText: correctOption }).first().click();
  } else {
    const numeric = page.locator('#arena-answer');
    await numeric.fill('777,7');
    await button(page, 'Сменить знак').click();
    assert.equal(await numeric.inputValue(), '-777,7');
  }
  return move(page, 'Отправить ответ');
}

const options = [
  [/наземной метеорологической станции/, /METAR/],
  [/1 — температура воздуха, 2 — точка росы/, /1 — точка росы, 2 — температура воздуха/],
  [/Скорость ветра/, /Направление ветра/],
];

async function play(pair, index) {
  const [a, b] = pair;
  for (let round = 1; round <= 3; round++) {
    await Promise.all(pair.map(page => page.locator('.arena-timer').getByText('Раунд ' + round + ' из 3').waitFor()));
    const left = await answer(a, round === 1 ? options[index][0] : undefined);
    assert.deepEqual(left.pairs[index].submitted, [true, false]);
    await a.locator('.arena-round [role=status]').waitFor();
    assert.equal(await button(a, 'Отправить ответ').count(), 0, 'A submitted answer is locked');
    if (!index && round === 1) {
      await a.reload();
      await a.locator('.arena-round [role=status]').waitFor();
      assert.equal(await button(a, 'Отправить ответ').count(), 0, 'A reload cannot re-open the same attempt');
    }
    const right = await answer(b, round === 1 ? options[index][1] : undefined);
    assert.deepEqual(right.pairs[index].score, [1, 0]);
    if (round === 3) assert.equal(right.pairs[index].status, 'finished');
  }
}

async function testArenaBrowser({ base, browser, fixture, report, capture }) {
  assert.ok(fixture.users.length >= 4, 'Arena needs four isolated test profiles');
  const contexts = [];
  const pages = [];
  try {
    for (let i = 0; i < 4; i++) {
      const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, locale: 'ru-RU', reducedMotion: 'reduce' });
      contexts.push(context);
      await context.addInitScript(() => localStorage.setItem('synopsis_26063_settings', JSON.stringify({ lowPower: true, soundEnabled: false })));
      const page = await context.newPage();
      page.on('pageerror', error => report.errors.push({ scenario: 'arena', message: error.message }));
      pages.push(page);
    }
    await Promise.all(pages.map((page, index) => open(page, base, fixture, index)));
    const [a, b, c, d] = pages;
    await button(a, 'Правила').click();
    await a.getByRole('dialog').waitFor();
    await a.keyboard.press('Escape');
    await capture(a, 'arena-duel-lobby');
    await move(a, 'Создать дуэль');
    await visible(a, '.arena-wait');
    await button(a, '← На станцию').click();
    const cancelling = a.waitForRequest(req => new URL(req.url()).pathname === '/api/arena' && req.method() === 'POST');
    assert.equal(await move(a, 'Покинуть комнату'), null);
    assert.equal((await cancelling).postDataJSON().action, 'cancelWaiting');
    await a.waitForURL(base + '/');
    await a.goto(base + '/duel');
    await join([a, b], false);
    await capture(a, 'arena-duel-round');
    await button(a, '← На станцию').click();
    await button(a, 'Остаться').click();
    await play([a, b], 0);
    await a.locator('.arena-results summary').click();
    assert.equal(await a.locator('.arena-results article').count(), 3);
    await Promise.all([a, b].map(async page => {
      assert.equal(await move(page, 'Новая игра'), null);
      await page.goto(base + '/cup');
      await visible(page, '.arena-entry');
    }));
    await join(pages, true);
    await capture(c, 'arena-cup-semi');
    await Promise.all([play([a, b], 0), play([c, d], 1)]);
    await a.locator('.arena-timer').getByText('Финал', { exact: true }).waitFor();
    await visible(b, '.arena-results');
    assert.equal(await b.locator('.arena-round').count(), 0);
    await capture(a, 'arena-cup-final');
    await play([a, c], 2);
    await Promise.all(pages.map(page => page.locator('.arena-results h2').getByText('Кубок получает ' + fixture.users[0].displayName, { exact: true }).waitFor()));
    await capture(a, 'arena-cup-winner');
    await Promise.all(pages.map(page => move(page, 'Новая игра')));
    await Promise.all([a, b].map(page => page.goto(base + '/duel')));
    await join([a, b], false);
    await button(b, '← На станцию').click();
    await button(b, 'Сдаться').click();
    await b.waitForURL(base + '/');
    await visible(a, '.arena-results');
    await move(a, '← На станцию');
    await a.waitForURL(base + '/');
    report.cases.push({ scenario: 'arena', players: 4, roundsPerMatch: 3, matchesCompleted: 4,
      checks: ['cancel-waiting', 'join-during-cancel', 'reload', 'locked-answer', 'spectator', 'final', 'review', 'surrender'] });
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
}

module.exports = { testArenaBrowser };
