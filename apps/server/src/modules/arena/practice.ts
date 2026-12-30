import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

type Mode = 'duel' | 'tournament';
type Stage = 'duel' | 'semi' | 'final';
type Report = {
  station_id: string;
  station_name: string;
  qc_status: string;
  decoded: { temperature_c: number; dewpoint_c: number; station_pressure_hpa: number };
};
type Observation = { id: string; name: string; t: number; td: number; p: number };

export function loadObservations(root: string): Observation[] {
  const bank: { telegrams: Report[] } = JSON.parse(readFileSync(resolve(root, 'telegrams/kn01_level1_bank.json'), 'utf8'));
  return bank.telegrams.filter(item => item.qc_status === 'passed').map(item => ({
    id: item.station_id, name: item.station_name.split(' (')[0],
    t: item.decoded.temperature_c, td: item.decoded.dewpoint_c, p: item.decoded.station_pressure_hpa,
  })).filter(o => [o.t, o.td, o.p].every(Number.isFinite));
}

const metrics = [
  { name: 'температура воздуха', unit: '°C', read: (o: Observation) => o.t },
  { name: 'точка росы', unit: '°C', read: (o: Observation) => o.td },
  { name: 'давление на станции', unit: 'гПа', read: (o: Observation) => o.p },
  { name: 'разность T − Td', unit: '°C', read: (o: Observation) => Math.round((o.t - o.td) * 10) / 10 },
];

function shuffled<T>(source: T[]) {
  const copy = [...source];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function draw(bank: Observation[], round: number, stage: Stage, now: number) {
  const metric = metrics[(round - 1 + Number(stage === 'final')) % metrics.length];
  const max = randomInt(2) === 1;
  const values = new Set<number>();
  const stations: Observation[] = [];
  for (const station of shuffled(bank)) {
    const value = metric.read(station);
    if (values.has(value) || stations.some(o => o.id === station.id)) continue;
    stations.push(station);
    values.add(value);
    if (stations.length === 6) break;
  }
  if (stations.length !== 6) throw new Error('Недостаточно сводок для тренировки');
  const value = max ? Math.max(...values) : Math.min(...values);
  const target = stations.find(o => metric.read(o) === value)!;
  return {
    stage, round, stations, deadline: now + 25_000,
    question: 'Выберите станцию · ' + (max ? 'максимум' : 'минимум') + ' · ' + metric.name,
    target, explanation: target.name + ' · ' + value.toFixed(1).replace('.', ',') + ' ' + metric.unit,
    botPoints: randomInt(100) < (stage === 'final' ? 85 : 65) ? 100 + randomInt(5, 21) : 0,
  };
}

type Result = { pick: string | null; correctId: string; explanation: string; points: number; rival: number };
type Game = ReturnType<typeof draw> & {
  revision: string; score: number; rival: number; history: Result[]; result?: Result;
  qualifier?: [number, number];
};

/** Unranked, in-memory practice. One current snapshot per account and mode.
 * The revision token makes delayed submissions harmless across tabs and retries.
 */
export class ArenaPractice {
  private readonly games = new Map<string, Game>();
  constructor(private readonly bank: Observation[]) {}

  snapshot(user: string, mode: Mode, action?: Record<string, unknown>, now = Date.now()) {
    const key = mode + '/' + user;
    let game = this.games.get(key);
    if (game && !game.result && game.deadline <= now) this.settle(game, null, now);
    if (action?.type === 'start' && (!game || (action.revision === game.revision && this.finished(game)))) {
      game = {
        ...draw(this.bank, 1, mode === 'duel' ? 'duel' : 'semi', now),
        score: 0, rival: 0, revision: randomUUID(), history: [],
      };
      this.games.set(key, game);
    } else if (game && action && action.revision === game.revision) {
      if (action.type === 'pick' && !game.result && typeof action.id === 'string' && game.stations.some(o => o.id === action.id)) {
        this.settle(game, action.id, now);
      } else if (action.type === 'next' && game.result && !this.finished(game)) {
        const advance = game.round === 5;
        game = {
          ...draw(this.bank, advance ? 1 : game.round + 1, advance ? 'final' : game.stage, now),
          revision: randomUUID(), score: advance ? 0 : game.score, rival: advance ? 0 : game.rival,
          history: advance ? [] : game.history, qualifier: advance ? [game.score, game.rival] : game.qualifier,
        };
        this.games.set(key, game);
      }
    }
    if (!game) return null;
    const { revision, stage, round, question, stations, score, rival, result, history, qualifier } = game;
    return { revision, stage, round, question, stations, score, rival, result, history, qualifier,
      remaining: result ? 0 : game.deadline - now, finished: this.finished(game) };
  }

  private finished(game: Game) {
    return Boolean(game.result && game.round === 5 && (game.stage !== 'semi' || game.score <= game.rival));
  }

  private settle(game: Game, pick: string | null, now: number) {
    const points = pick === game.target.id ? 100 + Math.ceil((game.deadline - now) / 1000) : 0;
    game.result = { pick, correctId: game.target.id, explanation: game.explanation, points, rival: game.botPoints };
    game.score += points;
    game.rival += game.botPoints;
    game.history.push(game.result);
    game.revision = randomUUID();
  }
}
