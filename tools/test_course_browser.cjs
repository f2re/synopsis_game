'use strict';
const assert = require('node:assert/strict');
const { login } = require('./test_saved_portrait_browser.cjs');
const { tasks } = require('../content/tasks/kn01_level1_templates.json');
const wording = require('../content/course/kn01_practice.ru.json');

// Exercise the actual controls. The published bank is only used by the test
// process to identify shuffled options. The site never loads this module.
async function fill(page, task) {
  const def = tasks.find(t => t.id === task.definitionId);
  const payload = task.payload;
  switch (task.response.kind) {
    case 'numeric': {
      const field = page.getByRole('textbox', { name: 'Числовой ответ' });
      await field.fill('1,2.0');
      assert.ok(await page.locator('.course-action').isDisabled());
      await field.fill(String(def.answer.value).replace('.', ','));
      break;
    }
    case 'choice': {
      const label = (wording[def.id]?.options ?? def.payload.options)[def.answer.value];
      await page.getByRole('radio', { name: label, exact: true }).check();
      break;
    }
    case 'findError':
      await page.getByRole('radio').nth(payload.stations.findIndex(s => s.id === def.answer.value)).check();
      break;
    case 'sequence': {
      const list = page.locator('.course-order');
      await list.first().getByRole('button', { name: /^Опустить/ }).click();
      for (const [position, index] of def.correct_order.entries()) {
        const step = payload.steps.find(s => s.label === def.steps[index]);
        const row = page.locator('[data-step="' + step.id + '"]');
        const ids = await list.evaluateAll(rows => rows.map(r => Number(r.dataset.step)));
        for (let i = ids.indexOf(step.id); i > position; i--) {
          await row.getByRole('button', { name: /^Поднять/ }).click();
        }
      }
      break;
    }
    default: assert.fail(task.response.kind);
  }
}

async function runCourseChecks({ browser, base, fixture, report, capture }) {
  const viewport = { width: 1366, height: 768 };
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  await context.addInitScript(() => localStorage.setItem('synopsis_26063_settings', JSON.stringify({ soundEnabled: false, lowPower: true })));
  try {
    const page = await context.newPage();
    page.on('pageerror', e => report.errors.push({ scenario: 'course', message: e.message }));
    await login(page, base, fixture, fixture.users[1]);
    const ticket = id => page.locator('[data-stage="' + id + '"] .course-ticket');
    const button = name => page.getByRole('button', { name, exact: true });
    const click = async (locator, route) => {
      const pending = page.waitForResponse(r => new URL(r.url()).pathname === '/api/course/' + route);
      await locator.click();
      const response = await pending;
      assert.equal(response.status(), 200, route);
      return response.json();
    };
    await page.locator('.hub-dock__route').click();
    // Delay a real foreground response while the window and interface arrive.
    // Lighting effects must not float over a room without its furniture.
    const front = '**/assets/atmosphere/station-room-r01/room-front.png';
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(front, async route => { await gate; await route.continue(); });
    try {
      await page.locator('.hub-course').click();
      await ticket('shift_c1').waitFor();
      await page.waitForFunction(() => document.querySelector('.workroom-backdrop .station-room-art__window')?.naturalWidth === 512);
      assert.equal(await page.locator('.workroom-backdrop .station-room-art__plane').isVisible(), false);
    } finally {
      release();
    }
    await page.locator('.workroom-backdrop[data-layers-ready=true] .station-room-art__plane').waitFor();
    await page.unroute(front);
    assert.equal(await page.locator('.course-ticket:disabled').count(), 5);
    await capture(page, 'course-map');
    // Test an alternative path through the three independent topics.
    for (const id of ['shift_c1', 'shift_c4', 'shift_c2', 'shift_c3', 'shift_c5', 'shift_exam']) {
      let run = await click(ticket(id), id + '/start');
      if (id === 'shift_c1') {
        await page.locator('.course-question').waitFor();
        await page.keyboard.press('Escape');
        assert.deepEqual(await click(ticket(id), run.id), run);
      }
      const total = id === 'shift_exam' ? 12 : id === 'shift_c5' ? 4 : 6;
      assert.equal(run.total, total);
      for (let i = 0; i < total; i++) {
        if (id === 'shift_c2' && i === 2) {
          await page.reload();
          assert.deepEqual(await click(ticket(id), run.id), run);
        }
        const task = run.task;
        await page.locator('[data-instance="' + task.instanceId + '"]').waitFor();
        if (!i || task.response.kind === 'findError') await capture(page, 'course-' + id + '-' + i);
        await fill(page, task);
        run = await click(page.locator('.course-question button[type=submit]'), run.id + '/answer');
        assert.equal(run.answered, i + 1);
        if (id === 'shift_exam' && i + 1 < total) assert.deepEqual(run.review, []);
        else assert.equal(run.review.at(-1).correct, true, task.definitionId);
        if (id !== 'shift_exam') await button(run.task ? 'Дальше' : 'К итогам').click();
      }
      assert.ok(run.passed);
      await button('Карта курса').click();
      await page.locator('[data-stage="' + id + '"][data-done=true] .course-log').click();
      const rows = page.locator('.course-summary summary');
      await rows.first().waitFor();
      assert.equal(await rows.count(), total);
      for (const summary of await rows.all()) {
        await summary.click();
        assert.ok(await summary.evaluate(el => el.parentElement.open));
        await summary.click();
      }
      await button('К карте').click();
      await ticket(id).waitFor();
      report.cases.push({ scenario: 'course', id, total, correct: run.review.filter(r => r.correct).length });
    }
    assert.equal(await page.locator('[data-done=true][data-stage]').count(), 6);
    await capture(page, 'course-all');
    const replay = await click(ticket('shift_c1'), 'shift_c1/start');
    assert.equal(replay.answered, 0);
    await button('К карте').click();
    await button('На станцию').click();
    await page.locator('.hub-dock').waitFor();
  } finally {
    await context.close();
  }
}
module.exports = { runCourseChecks };
