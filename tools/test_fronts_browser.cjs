/** Production code and server. Determine the key independently from each
 * visible stroke and glyph, including the relative sides of mixed symbols. */
'use strict';
const assert = require('node:assert/strict');
const { login } = require('./test_saved_portrait_browser.cjs');

async function testFrontsBrowser({ browser, base, fixture, capture, report }) {
  const page = await browser.newPage({ viewport: { width:1366, height:768 }, locale:'ru-RU' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', {name, exact:true});
  const feedback = page.locator('.front-feedback');
  const guide = page.locator('.desk-guide--scene');
  try {
    await login(page, base, fixture, fixture.users[1]);
    await page.locator('.hub-screen[data-world-state="ready"]').waitFor();
    await page.locator('[data-facade-id="cartography"] .station-sign').click();
    await button('Фронты на карте').click();
    await page.locator('.front-answers button:enabled').first().waitFor();
    await capture(page, 'fronts-name');
    assert.equal(await guide.getAttribute('data-cue'), 'study');
    assert.equal(await guide.evaluate(el => getComputedStyle(el).pointerEvents), 'none');
    const legend = button('Условные знаки');
    await legend.click();
    assert.equal(await guide.getAttribute('data-cue'), 'explain');
    assert.equal(await page.locator('#front-legend > div').count(), 4);
    await legend.press('Enter');
    assert.equal(await legend.getAttribute('aria-expanded'), 'false');
    const names = ['Холодный фронт', 'Тёплый фронт', 'Фронт окклюзии', 'Стационарный фронт'];
    const kinds = await page.locator('.front-chart svg > g').evaluateAll(groups => groups.flatMap(g => {
      const signs = [...g.querySelectorAll(':scope > g[fill]')];
      if (!signs.length) return [];
      const colors = new Set(signs.map(s => s.getAttribute('fill')));
      const triangular = signs.map(s => s.querySelector('path').getAttribute('d').includes('L'));
      const sides = new Set(signs.map(s => s.querySelector('path').getAttribute('transform').split('scale')[1]));
      if (colors.size === 1 && sides.size === 1 && triangular.every(Boolean) && colors.has('#0059ed')) return [0];
      if (colors.size === 1 && sides.size === 1 && triangular.every(v => !v) && colors.has('#fa263b')) return [1];
      if (!triangular.every((v,i) => !i || v !== triangular[i-1])) return [-1];
      if (sides.size === 1 && colors.has('#8711ce')) return [2];
      return [sides.size === 2 && colors.has('#0059ed') && colors.has('#fa263b') ? 3 : -1];
    }));
    assert.deepEqual([...kinds].sort(), [0,1,2,3]);
    for (let i=0; i<4; ++i) {
      const question = await page.locator('.front-instrument h2').innerText();
      const pin = page.locator('.front-pin[data-state="target"]');
      const index = i%2 ? kinds.indexOf(names.findIndex(n => question.endsWith(n.toLowerCase()))) :
        kinds[await page.locator('.front-chart svg > g').evaluateAll(groups =>
          groups.filter(g => g.querySelector(':scope > g[fill]')).findIndex(g =>
            g.querySelector(':scope > polyline').getAttribute('stroke') === '#ffe482'))];
      if (!(i%2)) {
        assert.equal(await pin.innerText(), '?');
        assert.equal(await page.locator('.front-pin').count(),1, 'Only answer keys are numbered when naming a front');
      }
      assert.ok(index>=0 && index<4);
      if (i===1) {
        const bounds = await page.locator('.front-chart svg').boundingBox();
        await page.mouse.click(bounds.x + bounds.width*.629, bounds.y + bounds.height*195/410);
        await page.getByText(/Здесь сходятся три фронта/).waitFor();
        assert.equal(await feedback.count(),0);
        assert.equal(await guide.getAttribute('data-cue'), 'consider');
        await page.setViewportSize({width:390,height:844});
        assert.ok(await page.locator('.desk-guide--compact').isVisible());
        assert.ok(await guide.isHidden());
        for (const b of await page.locator('.front-pin').all()) {
          const box = await b.boundingBox();
          assert.ok(box.width>=44 && box.height>=44);
        }
        await page.setViewportSize({width:1366,height:768});
        await capture(page, 'fronts-locate');
      }
      if (i%2) await button('Линия '+(index+1)).click();
      else await page.keyboard.press(String((index+(i===2?1:0))%4+1));
      await feedback.waitFor();
      assert.equal(await feedback.getAttribute('data-correct'),String(i!==2));
      assert.equal(await guide.getAttribute('data-cue'), i === 2 ? 'review' : 'correct');
      if (i===0) {
        await page.reload();
        await feedback.waitFor();
        await page.setViewportSize({width:1024,height:560});
        await capture(page, 'fronts-review-compact');
        const box = await feedback.locator('button').boundingBox();
        assert.ok(box.y+box.height<=560);
        await page.setViewportSize({width:1366,height:768});
      }
      if (i===2) await capture(page,'fronts-mistake');
      await feedback.locator('button').click();
      await feedback.waitFor({state:'hidden'});
    }
    await page.getByText('Вы распознали 3 из 4 фронтов').waitFor();
    await capture(page,'fronts-summary');
    await button('Пройти ещё раз').click();
    await page.locator('.front-answers button:enabled').first().waitFor();
    await page.keyboard.press('Escape');
    await page.waitForURL(base+'/');
    assert.deepEqual(errors,[]);
    report.cases.push({name:'fronts-shapes-and-navigation', attempts:4, correct:3, reload:true, retry:true});
  } finally { await page.close(); }
}
module.exports = { testFrontsBrowser };
