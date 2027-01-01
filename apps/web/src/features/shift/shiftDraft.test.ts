import test from 'node:test';
import assert from 'node:assert/strict';
import type { ShiftTask } from '../../api.ts';
import { clearShiftDraft, emptyShiftDraft, readShiftDraft, saveShiftDraft } from './shiftDraft.ts';

const entries = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
  getItem: (key: string) => entries.get(key) ?? null,
  setItem: (key: string, value: string) => entries.set(key, value),
  removeItem: (key: string) => entries.delete(key),
} });

const task: ShiftTask = {
  instanceId: 'shift:1', definitionId: 'example', contentPack: 'test', type: 'decode', difficulty: 1,
  question: 'Учебный пример', response: { kind: 'numeric' },
};

test('drafts are isolated by server shift, task and retry decision', () => {
  const first = { ...emptyShiftDraft(), numeric: '-1,6' };
  const retry = { ...emptyShiftDraft(), numeric: '2,' };
  saveShiftDraft('alice-shift', task, first, false, null);
  assert.deepEqual(readShiftDraft('alice-shift', task, false), { draft: first, first: null });
  assert.equal(readShiftDraft('bob-shift', task, false), null);
  assert.equal(readShiftDraft('alice-shift', { ...task, instanceId: 'shift:2' }, false), null);
  assert.equal(readShiftDraft('alice-shift', task, true), null);
  saveShiftDraft('alice-shift', task, retry, true, first);
  assert.deepEqual(readShiftDraft('alice-shift', task, true), { draft: retry, first });
  clearShiftDraft('alice-shift');
  assert.equal(readShiftDraft('alice-shift', task, true), null);
});

for (const kind of ['stationBoard', 'stationPlot']) {
  test(kind + ' restores partial marks and rejects collisions or unknown positions', () => {
    const map = { ...task, response: { kind }, payload: {
      observations: ['A', 'B'].map(id => ({ id, label: id, value: id })),
      slots: [{ id: 'left', x: 1, y: 1, kind: 'text' }, { id: 'right', x: 2, y: 2, kind: 'text' }],
    } };
    const draft = { ...emptyShiftDraft(), placements: { B: 'left' } };
    saveShiftDraft('map', map, draft, false, null);
    assert.deepEqual(readShiftDraft('map', map, false)?.draft, draft);
    for (const placements of [{ A: 'left', B: 'left' }, { A: 'unknown' }, { X: 'right' }]) {
      saveShiftDraft('map', map, { ...draft, placements }, false, null);
      assert.equal(readShiftDraft('map', map, false), null);
    }
  });
}

for (const kind of ['sequence', 'dependencySequence']) {
  test(kind + ' only restores a permutation of server-supplied steps', () => {
    const steps = [{ id: 2, label: 'Два' }, { id: 1, label: 'Один' }];
    const sequence = { ...task, response: { kind }, payload: { steps } };
    const draft = { ...emptyShiftDraft(), steps: [{ id: 1, label: 'Изменено' }, steps[0]] };
    saveShiftDraft('order', sequence, draft, false, null);
    assert.deepEqual(readShiftDraft('order', sequence, false)?.draft.steps, [steps[1], steps[0]]);
    saveShiftDraft('order', sequence, { ...draft, steps: [steps[1], steps[1]] }, false, null);
    assert.equal(readShiftDraft('order', sequence, false), null);
  });
}

test('choice and station selections must still exist in the server task', () => {
  const choice = { ...task, response: { kind: 'choice' }, payload: { options: [{ id: 0, label: 'Вариант' }] } };
  const control = { ...task, response: { kind: 'findError' }, payload: { stations: [{ id: 'A', name: 'А', x: 1, y: 1 }] } };
  saveShiftDraft('choice', choice, { ...emptyShiftDraft(), choiceIndex: 0 }, false, null);
  assert.equal(readShiftDraft('choice', choice, false)?.draft.choiceIndex, 0);
  assert.equal(readShiftDraft('choice', { ...choice, payload: {} }, false), null);
  saveShiftDraft('control', control, { ...emptyShiftDraft(), selectedStationId: 'A' }, false, null);
  assert.equal(readShiftDraft('control', control, false)?.draft.selectedStationId, 'A');
  assert.equal(readShiftDraft('control', { ...control, payload: {} }, false), null);
});

test('blocked and corrupted tab storage cannot prevent a shift', () => {
  entries.set('synopsis.shift.draft:broken', '{');
  assert.equal(readShiftDraft('broken', task, false), null);
  Object.defineProperty(globalThis, 'sessionStorage', { get() { throw Error('blocked'); } });
  assert.doesNotThrow(() => saveShiftDraft('broken', task, { ...emptyShiftDraft(), numeric: '1' }, false, null));
  assert.equal(readShiftDraft('broken', task, false), null);
  assert.doesNotThrow(() => clearShiftDraft('broken'));
});
