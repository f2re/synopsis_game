import type { AvatarPortrait, ShiftTask } from '../../api';

export type ArenaMode = 'duel' | 'cup';
export type ArenaAnswer = { value: number } | { choiceIndex: number };
export type ArenaAction =
  | { action: 'create'; mode: ArenaMode; requestId: string }
  | { action: 'join'; code: string; requestId: string }
  | { action: 'answer'; code: string; instanceId: string; answer: ArenaAnswer }
  | { action: 'leave' | 'cancelWaiting'; code: string };

export interface ArenaPlayer {
  name: string;
  portrait?: AvatarPortrait;
  left: boolean;
}
export interface ArenaReview {
  instanceId: string;
  round: number;
  question: string;
  expected: string;
  explanation: string;
  sources: Array<{ sourceId: string; locator: string }>;
  // Local to the pair, null means no answer by the deadline.
  correct: [boolean | null, boolean | null];
  selected: string | null;
}
export interface ArenaPair {
  stage: 'duel' | 'semi' | 'final';
  // All player references are room-local indexes into room.players, including 0.
  seats: [number, number];
  score: [number, number];
  seconds: [number, number];
  status: 'active' | 'finished';
  winner: number | null;
  reason: 'score' | 'draw' | 'forfeit' | 'timeout' | 'tiebreak' | 'lot' | null;
  round: number;
  rounds: number;
  deadline: number | null;
  submitted: [boolean, boolean];
  // Only the two participants can see their current task and closed rounds.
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
  winner: number | null;
}
export interface ArenaView {
  serverNow: number;
  room: ArenaRoom | null;
}
