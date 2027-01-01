import type { AvatarPortrait, AvatarProfile, ShiftTask } from '../../api';

export type ArenaMode = 'duel' | 'cup' | 'teams';
export type ArenaAnswer = { value: number } | { choiceIndex: number };
export type ArenaAction =
  | { action: 'create'; mode: ArenaMode; requestId: string }
  | { action: 'join'; code: string; requestId: string }
  | { action: 'answer'; code: string; instanceId: string; answer: ArenaAnswer }
  | { action: 'leave' | 'cancelWaiting'; code: string };

export interface ArenaPlayer {
  name: string;
  portrait?: AvatarPortrait;
  avatar?: AvatarProfile;
  left: boolean;
}
export interface ArenaReview {
  instanceId: string;
  round: number;
  question: string;
  expected: string;
  explanation: string;
  sources: Array<{ sourceId: string; locator: string }>;
  // One per seat, null means no answer. The choice itself is private.
  correct: (boolean | null)[];
  selected: string | null;
}
export interface ArenaPair {
  stage: 'duel' | 'semi' | 'final' | 'teams';
  // Room-local player indexes. In teams, one shared match has [0, 1, 2, 3].
  seats: number[];
  // Totals per side. Teams use even seats («Гроза») vs odd seats («Солнце»).
  score: [number, number];
  seconds: [number, number];
  status: 'active' | 'finished';
  // Team index (0 or 1) for teams, otherwise a room-local player index.
  winner: number | null;
  reason: 'score' | 'draw' | 'forfeit' | 'timeout' | 'tiebreak' | 'lot' | null;
  round: number;
  rounds: number;
  deadline: number | null;
  submitted: boolean[];
  // Only participants can see their current task and closed rounds.
  task: ShiftTask | null;
  review: ArenaReview[];
}
export interface ArenaRoom {
  code: string;
  mode: ArenaMode;
  status: 'waiting' | 'active' | 'finished' | 'expired';
  revision: number;
  expiresAt: number;
  me: number;
  players: ArenaPlayer[];
  // Two semi-finals start together. The final is appended when both close.
  pairs: ArenaPair[];
  // Same convention as ArenaPair.winner.
  winner: number | null;
}
export interface ArenaView {
  serverNow: number;
  room: ArenaRoom | null;
}
