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

async function join(pages, mode) {
  const create = { duel: 'Создать дуэль', cup: 'Создать турнир', teams: 'Создать матч 2 × 2' };
  const host = await move(pages[0], create[mode]);
  assert.equal(host.mode, mode);
  const code = await pages[0].locator('.arena-invite strong').innerText();
  assert.match(code, /^[A-Z0-9]{6}$/);
  if (mode === 'duel') {
    // A waiting-room confirmation cannot become a forfeit when the opponent joins.
    await button(pages[0], '← На станцию').click();
    await button(pages[0], 'Покинуть комнату').waitFor();
  }
  let joined = host;
  for (const page of pages.slice(1)) {
    await page.getByLabel('Код игры').fill(code.toLowerCase());
    const room = await move(page, 'Войти по коду');
    assert.equal(room.code, code);
    assert.equal(room.mode, mode);
    joined = room;
  }
  await Promise.all(pages.map(page => visible(page, '.arena-round')));
  await pages[0].getByRole('dialog').waitFor({ state: 'hidden' });
  return joined;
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

async function playTeams(pages, fixture, capture, report) {
  const sizes = [[1366, 768], [1280, 720], [1672, 941], [1920, 1080]];
  await Promise.all(pages.map((page, i) => page.setViewportSize({ width: sizes[i][0], height: sizes[i][1] })));
  const joined = await join(pages, 'teams');
  const outfits = joined.players.map(player => player.avatar);
  for (const { characterId, ...slots } of outfits) {
    assert.equal(Object.keys(slots).length, 11);
    if (characterId !== undefined) assert.ok(['sasha', 'varya', 'misha', 'lera', 'zhenya'].includes(characterId));
  }
  // Five tasks from the first arena bank. Each seat has a distinct personal record.
  const marks = [[1, 0, 1, 0], [1, 1, 0, 1], [0, 1, 1, 0], [1, 0, 0, 1], [1, 0, 1, 1]];
  const values = [null, '23,4', '1008,4', '7', '6'];
  const score = [0, 0];
  const names = fixture.users.map(user => user.displayName);
  for (const [i, flags] of marks.entries()) {
    await Promise.all(pages.map(async (page, seat) => {
      await page.locator('.arena-timer').getByText('Раунд ' + (i + 1) + ' из 5').waitFor();
      assert.deepEqual(await page.locator('.arena-points b').allTextContents(), score.map(String));
      const actors = await page.locator('.arena-actor').evaluateAll(nodes => nodes.map(node => ({
        desk: node.dataset.desk, profile: JSON.parse(node.querySelector('canvas').dataset.avatarKey),
      })));
      assert.equal(await page.locator('.arena-cast').getAttribute('data-transfer'), null, 'Reduced motion skips the transfer');
      assert.deepEqual(actors, [0, 1, 2, 3].map(index => ({
        desk: String(Math.floor(index / 2) === (i + 1) % 2), profile: outfits[index],
      })), 'Each teammate brings a complete outfit and takes a turn at the console');
      // A long player name once pushed the second portrait under the map even
      // though the document and the panel themselves reported no overflow.
      const clipped = await page.locator('.arena-round form').evaluate(form => {
        const board = form.getBoundingClientRect();
        const map = form.querySelector('.arena-signal').getBoundingClientRect();
        return [...form.querySelectorAll('.arena-place, .arena-run, .arena-record')].filter(item => {
          if (item.matches('.arena-run') && innerHeight <= 720 && !item.getClientRects().length) return false;
          const { left, right, width, height } = item.getBoundingClientRect();
          return !width || !height || left < board.left - 1 || right > board.right + 1 ||
            (item.closest('.arena-side-0') ? right > map.left : left < map.right);
        }).map(item => item.className);
      });
      assert.deepEqual(clipped, [], 'Team panels must stay beside the map at ' + sizes[seat].join('×'));
      if (i === 0) {
        assert.deepEqual(await page.locator('.arena-team-name strong').allTextContents(), ['Гроза', 'Солнце']);
        assert.deepEqual(await page.locator('.arena-place b').allTextContents(), [names[0], names[2], names[1], names[3]]);
        assert.equal(await page.locator('.arena-place[data-mine=true] b').innerText(), names[seat]);
      }
    }));
    if (i === 0) await capture(pages[0], 'arena-teams-open');
    if (i === 2) await capture(pages[2], 'arena-teams-round');
    if (i === 2) {
      const page = pages[0];
      const dialog = page.getByRole('dialog', { name: 'Журнал матча' });
      await page.locator('.arena-side-1 button').click();
      await dialog.waitFor();
      assert.equal(await dialog.locator('article').count(), 2, 'Only closed rounds belong in the journal');
      for (const name of names.slice(0, 4)) await dialog.getByText(name).waitFor();
      await button(page, 'К заданию').click();
      await dialog.waitFor({ state: 'hidden' });
      await page.locator('.arena-side-0 button').click();
      await dialog.waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    }
    const replies = await Promise.all(pages.map(async (page, seat) => {
      if (i) await page.locator('#arena-answer').fill(flags[seat] ? values[i] : '0');
      else {
        const card = page.locator('.arena-options label').filter({ hasText: options[0][1 - flags[seat]] });
        if (seat === 2) await page.keyboard.press(await card.locator('.arena-card-key').innerText());
        else await card.click();
        assert.ok(await card.locator('input').isChecked());
      }
      return move(page, 'Отправить ответ');
    }));
    // Only the last POST can close the round, regardless of network order.
    const closed = replies.filter(room => room.pairs[0].review.length === i + 1);
    assert.equal(closed.length, 1);
    flags.forEach((value, seat) => { score[seat % 2] += value; });
    assert.deepEqual(closed[0].pairs[0].score, score);
    assert.deepEqual(closed[0].pairs[0].review[i].correct, flags.map(Boolean));
  }
  assert.deepEqual(score, [7, 5]);
  await Promise.all(pages.map(page => page.locator('.arena-results h2').getByText('Победила команда «Гроза»', { exact: true }).waitFor()));
  await capture(pages[0], 'arena-teams-winner');
  await Promise.all(pages.map(async (page, seat) => {
    assert.deepEqual(await page.locator('.arena-points b').allTextContents(), ['7', '5']);
    const results = page.locator('.arena-results');
    await results.getByText('Ваша команда — «' + (seat % 2 ? 'Солнце' : 'Гроза') + '»', { exact: true }).waitFor();
    await results.locator('summary').click();
    const answers = results.locator('article p:first-of-type');
    assert.equal(await answers.count(), 5);
    for (const [i, flags] of marks.entries()) {
      assert.match(await answers.nth(i).innerText(), flags[seat] ? /^Верно · Ваш ответ/ : /^Ошибка · Ваш ответ/);
    }
    assert.equal(await move(page, 'Новая игра'), null);
    await page.setViewportSize({ width: 1366, height: 768 });
  }));
  report.cases.push({ scenario: 'arena-teams', players: 4, rounds: 5, score, sizes,
    checks: ['room-code', 'alternating-seats', 'keyboard-choice', 'shared-score', 'journal', 'private-review', 'leave'] });
}

async function testArenaBrowser({ base, browser, fixture, report, capture }) {
  require('./test_arena_performance.cjs').checkArenaPerformance();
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
    await join([a, b], 'duel');
    await capture(a, 'arena-duel-round');
    await a.locator('.arena-side-1 button').click();
    await a.getByRole('dialog', { name: 'Журнал дуэли' }).waitFor();
    await a.keyboard.press('1');
    assert.equal(await a.locator('.arena-options :checked').count(), 0, 'Journal blocks card shortcuts');
    await a.keyboard.press('Escape');
    await a.getByRole('dialog').waitFor({ state: 'hidden' });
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
    await join(pages, 'cup');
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
    await playTeams(pages, fixture, capture, report);
    await Promise.all([a, b].map(page => page.goto(base + '/duel')));
    await join([a, b], 'duel');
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
