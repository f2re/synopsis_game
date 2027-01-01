import type { ShiftTask, TaskStep } from '../../api';

export interface ShiftDraft {
  numeric: string;
  choiceIndex: number | null;
  steps: TaskStep[];
  placements: Record<string, string>;
  selectedStationId: string | null;
}

export function emptyShiftDraft(task?: ShiftTask): ShiftDraft {
  return { numeric: '', choiceIndex: null, steps: task?.payload?.steps ?? [], placements: {}, selectedStationId: null };
}

// The server issues a new UUID per owner and shift. Keep at most one unfinished
// task per shift in this tab. No profile, token, question or solution is stored.
const key = (shiftId: string) => 'synopsis.shift.draft:' + shiftId;

function pack(draft: ShiftDraft) {
  return { ...draft, steps: draft.steps.map(step => step.id) };
}

function unpack(task: ShiftTask, raw: unknown): ShiftDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const draft = emptyShiftDraft(task);
  const payload = task.payload;
  switch (task.response.kind) {
    case 'numeric':
      if (typeof data.numeric !== 'string' || data.numeric.length > 80) return null;
      draft.numeric = data.numeric;
      break;
    case 'choice':
      if (data.choiceIndex !== null && !payload?.options?.some(option => option.id === data.choiceIndex)) return null;
      draft.choiceIndex = typeof data.choiceIndex === 'number' ? data.choiceIndex : null;
      break;
    case 'sequence':
    case 'dependencySequence': {
      const ids = data.steps;
      if (!Array.isArray(ids) || ids.length !== draft.steps.length || new Set(ids).size !== ids.length) return null;
      const ordered = ids.map(id => draft.steps.find(step => step.id === id));
      if (!ordered.every((step): step is TaskStep => step !== undefined)) return null;
      draft.steps = ordered;
      break;
    }
    case 'stationBoard':
    case 'stationPlot': {
      if (!data.placements || typeof data.placements !== 'object' || Array.isArray(data.placements)) return null;
      const unused = new Set(payload?.slots?.map(slot => slot.id));
      const observations = new Set(payload?.observations?.map(item => item.id));
      for (const [id, slot] of Object.entries(data.placements)) {
        if (!observations.has(id) || typeof slot !== 'string' || !unused.delete(slot)) return null;
        draft.placements[id] = slot;
      }
      break;
    }
    case 'findError':
      if (data.selectedStationId !== null && !payload?.stations?.some(station => station.id === data.selectedStationId)) return null;
      draft.selectedStationId = typeof data.selectedStationId === 'string' ? data.selectedStationId : null;
      break;
    default: return null;
  }
  return draft;
}

export function readShiftDraft(shiftId: string, task: ShiftTask, retry: boolean) {
  try {
    const stored = JSON.parse(sessionStorage.getItem(key(shiftId)) ?? 'null');
    if (stored?.instanceId !== task.instanceId || stored.definitionId !== task.definitionId || stored.retry !== retry) return null;
    const draft = unpack(task, stored.draft);
    return draft && { draft, first: retry ? unpack(task, stored.first) : null };
  } catch { return null; }
}

export function saveShiftDraft(shiftId: string, task: ShiftTask, draft: ShiftDraft, retry: boolean, first: ShiftDraft | null) {
  try {
    if (!retry && !draft.numeric && draft.choiceIndex === null && !draft.selectedStationId &&
        !Object.keys(draft.placements).length && draft.steps.every((step, index) => step.id === task.payload?.steps?.[index]?.id)) {
      clearShiftDraft(shiftId);
      return;
    }
    sessionStorage.setItem(key(shiftId), JSON.stringify({
      instanceId: task.instanceId, definitionId: task.definitionId, retry,
      draft: pack(draft), first: first && pack(first),
    }));
  } catch { /* Local drafts are optional. Grading is a separate server action. */ }
}

export function clearShiftDraft(shiftId: string) {
  try { sessionStorage.removeItem(key(shiftId)); } catch { /* Optional tab storage. */ }
}
