'use strict';

const assert = require('node:assert/strict');
const { articles } = require('../content/library/synoptic_library.json');

// Check the intended syllabus independently of the component's queue.
const desks = {
  lab: ['sounding', 'absolute-topography', 'relative-topography'],
  radar: ['cloud-cover', 'precipitation', 'present-weather'],
  cartography: ['map-highlighting', 'isobars', 'fronts'],
};

async function checkDesks({ page, base, report, waitForCampus }) {
  const dialog = page.locator('.hub-dialog[open]');
  const card = dialog.locator('.study-desk__card');
  const button = name => dialog.getByRole('button', { name, exact: true });
  const read = button('Читать в библиотеке');
  const show = button('Показать объяснение');
  const known = button('Помню');
  const repeat = button('Повторить');
  const close = button('Закрыть окно');
  const key = value => page.keyboard.press(value);
  const focused = async (target, label) => {
    assert.ok(await target.evaluate(el => el === document.activeElement), 'Keyboard focus: ' + label);
  };
  async function checkCard(article, done) {
    await card.getByRole('heading', { name: article.title, exact: true }).waitFor();
    await dialog.getByText(`Разобрано ${done} из 3`, { exact: true }).waitFor();
    assert.equal(await dialog.locator('[data-complete=true]').count(), done);
    assert.equal(await card.locator('.study-desk__tip').count(), 0, 'Hide the previous answer');
    assert.ok(!(await card.innerText()).includes(article.summary), 'No answer before reveal');
    assert.ok(await show.isVisible() && await read.isVisible());
    assert.ok(!await repeat.isVisible() && !await known.isVisible());
  }

  async function reveal(article, done) {
    await checkCard(article, done);
    await key('Tab');
    await focused(show, 'show explanation');
    await key('Enter');
    await known.waitFor();
    await focused(card.locator('h3'), 'revealed heading');
    await key('Tab');
    await focused(known, 'remember after reveal');
    assert.deepEqual(await card.locator('p').allTextContents(), [article.summary, article.tip], article.id);
    const invalid = await card.evaluate(node => [...node.querySelectorAll('button,p,h3')].filter(el => {
      const b = el.getBoundingClientRect();
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) return true;
      return el.tagName === 'BUTTON' && (b.width < 44 || b.height < 44 ||
        !el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)));
    }).map(el => el.textContent));
    assert.deepEqual(invalid, [], article.id + ': clipped text or obstructed controls');
  }

  async function readArticle(article) {
    await focused(read, 'open library');
    await key('Enter');
    const book = page.locator('#library-book');
    await book.getByRole('heading', { name: article.title, exact: true }).waitFor();
    const url = new URL(page.url());
    assert.equal(url.origin + url.pathname, base + '/library');
    assert.equal(url.searchParams.get('q'), article.title);
    assert.equal(url.searchParams.get('read'), article.id);
    assert.equal(await book.locator('.library-definition').textContent(), article.summary);
    assert.equal(await book.locator('.library-tip p').textContent(), article.tip);
    assert.ok(article.sources.length > 0);
    assert.equal(await book.locator('.library-sources li').count(), article.sources.length);
    await page.waitForFunction(() => document.activeElement?.closest('.library-screen') !== null);
    await key('Escape');
    const result = page.locator('.library-result[aria-current=true]');
    await result.waitFor();
    assert.equal(await result.getAttribute('data-article-id'), article.id);
    assert.equal(await page.locator('#library-search').inputValue(), article.title);
    await page.locator('.library-back').click();
    await waitForCampus(page);
    assert.equal(new URL(page.url()).pathname, '/');
    assert.equal(await dialog.count(), 0);
  }

  for (const [desk, ids] of Object.entries(desks)) {
    const deck = ids.map(id => {
      const entries = articles.filter(article => article.id === id);
      assert.equal(entries.length, 1, id);
      return entries[0];
    });
    const sign = page.locator(`[data-facade-id="${desk}"]`);
    const opened = async () => {
      await dialog.locator(`[data-desk="${desk}"]`).waitFor();
      await focused(close, desk + ' dialog');
    };
    const closed = async () => {
      await dialog.waitFor({ state: 'hidden' });
      await focused(sign, desk + ' return');
    };
    await sign.locator('.station-sign').click();
    await opened();
    await key('Shift+Tab');
    await focused(read, 'reverse tab stays in dialog');
    await key('Tab');
    await focused(close, 'tab wraps');
    await key('Escape');
    await closed();
    await key('Space');
    await opened();
    const mapShortcut = async () => {
      if (desk !== 'cartography') return;
      await key('Tab');
      await focused(button('Фронты на карте'), 'cartography exercise');
    };
    await mapShortcut();
    // Repeat moves the first term behind the others, without earning progress.
    for (const [index, done, again] of [[0, 0, true], [1, 0], [2, 1], [0, 2]]) {
      await reveal(deck[index], done);
      if (again) {
        await key('Tab');
        await focused(repeat, 'repeat');
      }
      await key('Space');
      await focused(card.locator('h3'), 'next card or completion');
    }
    await card.getByText('Все карточки разобраны', { exact: true }).waitFor();
    await card.getByText('Карточек разобрано — 3. Повторов — 1.', { exact: true }).waitFor();
    assert.equal(await dialog.locator('[data-complete=true]').count(), 3);
    assert.ok(!await read.isVisible() && !await show.isVisible());
    await button('Пройти ещё раз').click();
    await checkCard(deck[0], 0);
    await close.click();
    await closed();

    for (const [index, article] of deck.entries()) {
      await sign.press('Enter');
      await opened();
      if (index) await mapShortcut();
      for (let n = 0; n < index; n++) {
        await reveal(deck[n], n);
        await key('Space');
      }
      await checkCard(article, index);
      if (!index) await key('Shift+Tab');
      else {
        await reveal(article, index);
        await key('Tab');
        await key('Tab');
      }
      await readArticle(article);
    }
    report.cases.push({ name: 'station-study-desk-' + desk, articles: ids, keyboard: true, repeat: true, restart: true });
  }
}

module.exports = { checkDesks };
