import { createHash } from 'node:crypto';
import type { AvatarPortrait, AvatarProfile } from '../identity/model.js';
import { buildPracticeTask, loadPracticePack, reviewPracticeTask } from '../shift/practicePack.js';
import { ShiftError } from '../shift/shiftService.js';

const WAIT_MS = 10 * 60_000;
const ROUND_MS = 45_000;
const BASE_ROUNDS = 3;
const TEAM_ROUNDS = 5;
// A closed round must not disclose a later question, even across parallel semi-finals.
const templates = [
  ['tmpl_c1_aaxx_header', 'tmpl_c2_positive_temp', 'tmpl_c3_station_pressure_decode',
    'tmpl_c4_cloud_cover_octas', 'tmpl_c4_wind_speed'],
  ['tmpl_c2_temp_vs_dewpoint', 'tmpl_c2_negative_dewpoint', 'tmpl_c3_sea_pressure_restore',
    'tmpl_c1_utc_hour', 'tmpl_c4_wind_direction'],
  ['tmpl_c4_cloud_and_wind_anatomy', 'tmpl_exam_temp_arctic', 'tmpl_exam_anticyclone_pressure',
    'tmpl_c3_deep_cyclone_pressure'],
];

export async function arenaBank(contentRoot: string) {
  const { definitionOf } = await loadPracticePack(contentRoot);
  const tasks = templates.map(row => row.map(definitionOf));
  const ids = tasks.flat().map(task => task.id);
  if (new Set(ids).size !== ids.length || tasks.flat().some(d => !d.explanation || (d.type !== 'choice' && d.type !== 'decode'))) {
    throw Error('Неподходящие задания для парной игры');
  }
  return { tasks, revision: createHash('sha256').update(JSON.stringify(tasks)).digest('hex') };
}

type Bank = Awaited<ReturnType<typeof arenaBank>>;
type Tuple<T> = [T, T];
type Player = { uid: string; name: string; avatar?: AvatarProfile; portrait?: AvatarPortrait };
type Guess = { value: number } | { choiceIndex: number };
export type Move = { uid: string; at: number } & (
  | { action: 'create' | 'join'; requestId: string; player: Player }
  | { action: 'answer'; instanceId: string; answer: Guess }
  | { action: 'leave' }
);
export interface RecordBook {
  code: string;
  groupId: string;
  mode: 'duel' | 'cup' | 'teams';
  secret: string;
  revision: string;
  moves: Move[];
}

type Mark = ReturnType<typeof reviewPracticeTask>;
type Response = { mark: Mark; seconds: number };
type Reason = 'score' | 'draw' | 'forfeit' | 'timeout' | 'tiebreak' | 'lot';
interface Review {
  instanceId: string;
  round: number;
  question: string;
  expected: string;
  explanation: string;
  sources: Mark['sources'];
  correct: (boolean | null)[];
  selected: (string | null)[];
}
interface Pair {
  stage: 'duel' | 'semi' | 'final' | 'teams';
  // Seats and responses are per participant. Scores and time are per side.
  seats: number[];
  score: Tuple<number>;
  seconds: Tuple<number>;
  winner: number | null;
  reason: Reason | null;
  rounds: number;
  deadline: number;
  instance: ReturnType<typeof buildPracticeTask>;
  responses: (Response | null)[];
  review: Review[];
}

function conflict(message: string): never {
  throw new ShiftError(409, message, 'arena_conflict');
}

// Replay only accepted, server-timestamped moves. Scores, deadlines, explanations,
// and even the bracket are derived, never loaded as authoritative client data.
export class ArenaMatch {
  private players: (Player & { left: boolean })[] = [];
  private pairs: Pair[] = [];
  private status: 'waiting' | 'active' | 'finished' | 'expired' = 'waiting';
  private winner: number | null = null;
  private revision = 0;
  private readonly expiresAt: number;

  constructor(readonly book: RecordBook, private readonly bank: Bank) {
    this.expiresAt = book.moves[0].at + WAIT_MS;
    if (book.revision !== bank.revision || book.moves[0].action !== 'create') throw Error('Несовместимая запись матча');
    let previous = 0;
    for (const [i, move] of book.moves.entries()) {
      if (!Number.isSafeInteger(move.at) || move.at < previous || !move.uid || (i > 0 && move.action === 'create')) {
        throw Error('Некорректная история матча');
      }
      previous = move.at;
      this.advance(move.at);
      this.play(move);
    }
  }

  seat(uid: string) {
    return this.players.findIndex(p => !p.left && p.uid === uid);
  }

  private startTask(index: number, number: number) {
    const nonce = createHash('sha256').update(this.book.secret + ':' + index + ':' + number).digest();
    return buildPracticeTask(this.bank.tasks[index][number - 1], nonce.readUInt32BE(16), nonce.subarray(0, 16).toString('hex'));
  }

  private startPair(stage: Pair['stage'], seats: Tuple<number> | [0, 1, 2, 3], at: number) {
    this.pairs.push({
      stage, seats, rounds: stage === 'teams' ? TEAM_ROUNDS : BASE_ROUNDS, score: [0, 0], seconds: [0, 0],
      reason: null, winner: null, deadline: at + ROUND_MS,
      instance: this.startTask(this.pairs.length, 1), responses: seats.map(() => null), review: [],
    });
  }

  private closeIfReady(pair: Pair, at: number) {
    if (pair.seats.every((seat, index) => this.players[seat].left || pair.responses[index])) {
      this.closeRound(pair, at);
    }
  }

  // Advance at each historical deadline, even if everyone disconnected during a semi-final.
  advance(now: number) {
    if (this.status === 'waiting' && now >= this.expiresAt) {
      this.status = 'expired';
      this.revision++;
    }
    while (this.status === 'active') {
      const due = this.pairs.filter(p => !p.reason && p.deadline <= now).sort((a, b) => a.deadline - b.deadline)[0];
      if (!due) return;
      this.closeRound(due, due.deadline);
    }
  }

  private play(move: Move) {
    const seat = this.seat(move.uid);
    this.revision++;
    switch (move.action) {
      case 'create':
      case 'join': {
        if (this.status !== 'waiting' || seat !== -1 || move.player.uid !== move.uid) conflict('Набор участников завершён.');
        this.players.push({ ...move.player, left: false });
        if (this.players.length === (this.book.mode === 'duel' ? 2 : 4)) {
          this.status = 'active';
          if (this.book.mode === 'duel') this.startPair('duel', [0, 1], move.at);
          else if (this.book.mode === 'teams') this.startPair('teams', [0, 1, 2, 3], move.at);
          else {
            this.startPair('semi', [0, 1], move.at);
            this.startPair('semi', [2, 3], move.at);
          }
        }
        break;
      }
      case 'leave': {
        if (seat < 0) conflict('Вы уже вышли из комнаты.');
        if (this.status === 'waiting') {
          this.players.splice(seat, 1);
          if (!this.players.length) this.status = 'expired';
          return;
        }
        this.players[seat].left = true;
        const pair = this.pairs.find(p => !p.reason && p.seats.includes(seat));
        if (pair) {
          const side = pair.seats.indexOf(seat) % 2;
          if (pair.seats.some((s, i) => i % 2 === side && !this.players[s].left)) {
            // A remaining teammate can play on. A confirmed response still counts.
            this.closeIfReady(pair, move.at);
          } else this.finish(pair, 'forfeit', 1 - side, move.at);
        }
        break;
      }
      case 'answer': {
        const pair = this.pairs.find(p => !p.reason && p.seats.includes(seat));
        if (!pair || pair.instance.publicTask.instanceId !== move.instanceId) conflict('Раунд закрыт. Обновите игру.');
        const index = pair.seats.indexOf(seat);
        if (pair.responses[index]) conflict('Ответ уже принят.');
        const mark = reviewPracticeTask(pair.instance, move.answer);
        pair.responses[index] = { mark, seconds: Math.floor((move.at + ROUND_MS - pair.deadline) / 1000) };
        this.closeIfReady(pair, move.at);
        break;
      }
      default: throw Error('Неизвестный ход матча');
    }
  }

  private closeRound(pair: Pair, at: number) {
    this.revision++;
    const { instance, responses } = pair;
    // With no responses the engine still supplies the approved explanation and expected answer.
    const sample = responses.find(r => r !== null)?.mark ?? reviewPracticeTask(instance,
      instance.publicTask.response.kind === 'numeric' ? { value: 0 } : { choiceIndex: 0 });
    const { question, expected, explanation, sources } = sample;
    const round = pair.review.length + 1;
    pair.review.push({
      instanceId: instance.publicTask.instanceId, round, question, expected, explanation: explanation!, sources,
      correct: responses.map(r => r?.mark.correct ?? null),
      selected: responses.map(r => r?.mark.selected ?? null),
    });
    responses.forEach((r, i) => {
      if (r?.mark.correct) {
        // In a pair this is the local seat, even for a final with arbitrary room seats.
        // In teams, the first and third entrants play the second and fourth.
        const side = i % 2;
        pair.score[side]++;
        pair.seconds[side] += r.seconds;
      }
    });

    if (round >= pair.rounds) {
      const points = pair.score[0] - pair.score[1];
      if (points !== 0) return this.finish(pair, 'score', points > 0 ? 0 : 1, at);
      if (pair.stage === 'teams') return this.finish(pair, 'draw', null, at);
      const submitted = [0, 1].map(i => pair.review.some(r => r.correct[i] !== null));
      if (!submitted[0] || !submitted[1]) {
        return this.finish(pair, 'timeout', submitted[0] ? 0 : submitted[1] ? 1 : null, at);
      }
      if (pair.stage === 'duel') return this.finish(pair, 'draw', null, at);
      if (round > BASE_ROUNDS) {
        const seconds = pair.seconds[0] - pair.seconds[1];
        if (Math.abs(seconds) >= 2) return this.finish(pair, 'tiebreak', seconds < 0 ? 0 : 1, at);
        if (pair.stage === 'final') return this.finish(pair, 'draw', null, at);
        if (round === 5) {
          const lot = createHash('sha256').update(this.book.secret + ':lot:' + this.pairs.indexOf(pair)).digest()[0] % 2;
          return this.finish(pair, 'lot', lot, at);
        }
      }
      pair.rounds++;
    }
    pair.responses = pair.seats.map(() => null);
    pair.deadline = at + ROUND_MS;
    pair.instance = this.startTask(this.pairs.indexOf(pair), round + 1);
  }

  private finish(pair: Pair, reason: Reason, side: number | null, at: number) {
    pair.reason = reason;
    pair.winner = side === null || pair.stage === 'teams' ? side : pair.seats[side];
    if (this.pairs.some(p => !p.reason)) return;
    if (pair.stage === 'semi') {
      const seats = this.pairs.map(p => p.winner).filter((s): s is number => s !== null && !this.players[s].left);
      if (seats.length === 2) return this.startPair('final', [seats[0], seats[1]], at);
      this.winner = seats[0] ?? null;
    } else this.winner = pair.winner;
    this.status = 'finished';
  }

  view(uid: string) {
    const me = this.seat(uid);
    if (me === -1) return null;
    return {
      code: this.book.code, mode: this.book.mode, status: this.status, me, revision: this.revision,
      expiresAt: this.expiresAt, winner: this.winner,
      players: this.players.map(({ name, avatar, portrait, left }) => ({ name, avatar, portrait, left })),
      pairs: this.pairs.map(pair => {
        const { stage, seats, score, seconds, winner, reason, rounds } = pair;
        const own = seats.indexOf(me);
        return {
          stage, seats, score, seconds, winner, reason, rounds,
          status: reason ? 'finished' as const : 'active' as const,
          round: Math.min(pair.review.length + 1, rounds),
          deadline: reason ? null : pair.deadline,
          submitted: pair.responses.map(Boolean),
          task: !reason && own >= 0 ? pair.instance.publicTask : null,
          review: own < 0 ? [] : pair.review.map(({ selected, ...rest }) => ({ ...rest, selected: selected[own] })),
        };
      }),
    };
  }
}
