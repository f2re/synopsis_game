import { randomInt, randomUUID } from 'node:crypto';
import { ShiftError } from './shiftService.js';

// Stable drawing IDs shared with SynopticChart. The browser needs to draw all
// four symbols; it never computes the authoritative result or receives a key.
const legend = [
  ['Холодный фронт', 'На сплошной синей линии только треугольники.'],
  ['Тёплый фронт', 'На сплошной красной линии только полукружия.'],
  ['Фронт окклюзии', 'Фиолетовые треугольники и полукружия чередуются по одну сторону линии.'],
  ['Стационарный фронт', 'Синие треугольники и красные полукружия расположены по разные стороны линии.'],
];
function shuffle() {
  const values = [0,1,2,3];
  for (let i=3; i>0; --i) {
    const j = randomInt(i+1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

interface Round {
  instanceId: string;
  kind: number;
  mode: 'name' | 'locate';
  choice?: number;
}
interface Session {
  order: number[];
  rounds: Round[];
  index: number;
}
const stale = () => new ShiftError(409, 'Тренировка изменилась. Обновите карту.', 'front_stale');

function review({order}: Session, {kind, mode, choice}: Round) {
  const marker = order.indexOf(kind);
  const expected = mode === 'name' ? kind : marker;
  return { mode, marker, choice, expected, correct: choice === expected, name: legend[kind][0], explanation: legend[kind][1] };
}
function present(s: Session) {
  const round = s.rounds[s.index];
  const history = s.rounds.filter(r => r.choice !== undefined).map(r => review(s,r));
  return { order: s.order, history, names: legend.map(([name]) => name),
    task: !round ? null : {
      instanceId: round.instanceId, mode: round.mode,
      marker: round.mode === 'name' ? s.order.indexOf(round.kind) : null,
      question: round.mode === 'name'
        ? 'Какой фронт выделен на карте?'
        : `Найдите на карте ${legend[round.kind][0].toLowerCase()}`,
      answered: round.choice !== undefined,
    } };
}

/** One ungraded exercise per signed-in player, kept for this server process only. */
export class FrontPractice {
  private sessions = new Map<string, Session>();

  handle(user: string, input?: Record<string, unknown>) {
    let s = this.sessions.get(user);
    if (input === undefined) return s ? present(s) : null;
    if (input.action === 'start') {
      if (!s || !s.rounds[s.index]) {
        s = { order: shuffle(), index: 0, rounds: shuffle().map((kind, i) =>
          ({ instanceId: randomUUID(), kind, mode: i%2 === 0 ? 'name' : 'locate' })) };
        this.sessions.set(user, s);
      }
      return present(s);
    }
    if (!s) throw stale();
    const i = s.rounds.findIndex(item => item.instanceId === input.instanceId);
    if (i < 0 || i > s.index) throw stale();
    const round = s.rounds[i];
    if (input.action === 'next' && round.choice !== undefined) {
      if (s.index === i) s.index++;
      return present(s);
    }
    if (input.action !== 'answer' || typeof input.choice !== 'number' || !Number.isInteger(input.choice) ||
        input.choice < 0 || input.choice > 3) {
      throw new ShiftError(400, 'Выберите один из четырёх вариантов.', 'front_choice');
    }
    if (round.choice !== undefined && round.choice !== input.choice) throw stale();
    round.choice = input.choice;
    return present(s);
  }
}
