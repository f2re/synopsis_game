import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { assertPublicTaskSafe, createTaskInstance, validateTaskAnswer } from '@synopsis/content-engine';
import { DEFAULT_AVATAR } from '../identity/model.js';
import { EquipmentService } from '../equipment/equipmentService.js';
import { ShiftService } from './shiftService.js';

const CONTENT_ROOT = resolve(process.cwd(), '../../content');
const START_ID = 'variant-two-start-00000001';

async function fixture() {
  const temp = await mkdtemp(join(tmpdir(), 'synopsis-kn01-v2-'));
  const equipment = new EquipmentService({ storePath: join(temp, 'training.json') });
  const svc = new ShiftService({ contentRoot: CONTENT_ROOT, attemptLogPath: join(temp, 'attempts.jsonl'), equipment });
  await svc.init();
  return { svc, equipment, cleanup: () => rm(temp, { recursive: true, force: true }) };
}

const answers: Record<string, number> = {
  kn01_v2_decode_t: -4.6,
  kn01_v2_decode_td: -6.2,
  kn01_v2_decode_station_p: 1001.3,
  kn01_v2_decode_sea_p: 1010.8,
  kn01_v2_decode_tendency: 0.4,
  kn01_v2_encode_t: 11046,
  kn01_v2_encode_td: 21062,
  kn01_v2_encode_station_p: 30013,
  kn01_v2_encode_sea_p: 40108,
  kn01_v2_encode_wind: 62708,
};
const expectedPlacements: Record<string, Record<string, string>> = {
  kn01_v2_plot_station: { obs_t:'slot_nw', obs_td:'slot_sw', obs_p:'slot_ne', obs_wind:'slot_center' },
  kn01_v2_plot_board: { a_t:'a_nw', a_td:'a_sw', b_t:'b_nw', b_td:'b_sw', c_t:'c_nw', c_td:'c_sw' },
};

function answer(task: NonNullable<ReturnType<ShiftService['variantTwoLobby']>['session']>['task']) {
  assert.ok(task);
  if (task.response.kind === 'choice') {
    const options = task.payload?.options as Array<{ id: number; label: string }>;
    const choice = options.find(o => o.label === 'Сводка погоды с наземной метеорологической станции');
    assert.ok(choice);
    return { choiceIndex: choice.id };
  }
  if (task.response.kind === 'stationPlot' || task.response.kind === 'stationBoard') {
    const placements = expectedPlacements[task.definitionId];
    assert.ok(placements);
    return { placements };
  }
  const value = answers[task.definitionId];
  assert.ok(Number.isFinite(value), task.definitionId);
  return { value };
}

test('variant two is separate from the accepted first level and starts without client answers', async () => {
  const f = await fixture();
  try {
    assert.equal(f.svc.levelOneLobby('student').total, 6);
    const lobby = f.svc.variantTwoLobby('student');
    assert.equal(lobby.total, 13);
    assert.equal(lobby.session, null);
    const run = await f.svc.startVariantTwo('student', DEFAULT_AVATAR, START_ID);
    assert.equal(run.mode, 'level-one-v2');
    assert.equal(run.contentStatus, 'draft');
    assert.equal(run.contentPack, 'kn01_first_variant_two@0.1.0');
    assert.equal(run.task?.definitionId, 'tmpl_c1_aaxx_header');
    assertPublicTaskSafe(run.task!);
    assert.equal(JSON.stringify(run).includes('correctAnswer'), false);
    assert.equal(f.svc.variantTwoLobby('student').session?.id, run.id);
    assert.equal(f.svc.levelOneLobby('student').session, null);
    const replay = await f.svc.startVariantTwo('student', DEFAULT_AVATAR, START_ID);
    assert.equal(replay.id, run.id);
  } finally { await f.cleanup(); }
});

test('full decoding / encoding / station-plot mission is server validated and saves without rewards', async () => {
  const f = await fixture();
  try {
    let run = await f.svc.startVariantTwo('student', DEFAULT_AVATAR, START_ID);
    const start = run.id;
    const visited: string[] = [];
    while (run.task) {
      const current = run.task;
      assertPublicTaskSafe(current);
      visited.push(current.definitionId);
      const result = await f.svc.submitLevelOneAnswer('student', run.id, current.instanceId, answer(current));
      assert.equal(result.feedback.correct, true, current.definitionId);
      run = result.session;
    }
    assert.equal(run.id, start);
    assert.equal(run.status, 'completed');
    assert.equal(run.progress.correct, 13);
    assert.equal(run.review.length, 13);
    assert.ok(visited.includes('kn01_v2_encode_t'));
    assert.ok(visited.includes('kn01_v2_plot_station'));
    assert.ok(visited.includes('kn01_v2_plot_board'));
    assert.equal(f.svc.levelOneLobby('student').completedRuns, 0);
    assert.equal(f.svc.equipment.getEquipment('student', DEFAULT_AVATAR).stats.completedShifts, 0);
    assert.equal(f.svc.variantTwoLobby('student').completedRuns, 1);
    const again = await f.svc.startVariantTwo('student', DEFAULT_AVATAR, 'variant-two-repeat-000001');
    assert.notEqual(again.id, start);
  } finally { await f.cleanup(); }
});

test('content-engine rejects wrongly placed observations and validates the correct board', async () => {
  const content = await import('node:fs/promises');
  const root = JSON.parse(await content.readFile(join(CONTENT_ROOT, 'tasks/kn01_first_variant_two.json'), 'utf8')) as {
    tasks: Array<{ id: string; type: string; [key: string]: unknown }>
  };
  const definition = root.tasks.find(t => t.id === 'kn01_v2_plot_station')!;
  const instance = createTaskInstance(definition as any, { seed: 1, instanceId: 'v2-test-plot', contentPack: 'v2' });
  assertPublicTaskSafe(instance.publicTask);
  const good = expectedPlacements.kn01_v2_plot_station;
  assert.equal(validateTaskAnswer(definition as any, instance.validationContext, { placements: good }).correct, true);
  assert.equal(validateTaskAnswer(definition as any, instance.validationContext, { placements: { ...good, obs_t: 'slot_sw' } }).correct, false);
});
