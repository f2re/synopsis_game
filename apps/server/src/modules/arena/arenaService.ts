import { randomInt, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { SessionUser } from '../identity/model.js';
import { requireLevelOnePlayer } from '../shift/levelOneAccess.js';
import { LEVEL_ONE_REQUEST_ID } from '../shift/levelOneRules.js';
import { ShiftError } from '../shift/shiftService.js';
import { arenaBank, ArenaMatch, type Move, type RecordBook } from './arenaMatch.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE = new RegExp('^[' + ALPHABET + ']{6}$');
const RETENTION_MS = 24 * 60 * 60_000;

type User = Pick<SessionUser, 'id' | 'roles' | 'displayName' | 'groupId' | 'status' | 'avatar' | 'avatarPortrait'>;
interface Options {
  contentRoot: string;
  storePath: string;
  now?: () => number;
}

function invalid(): never {
  throw new ShiftError(400, 'Проверьте данные запроса.', 'arena_input');
}

function missing(): never {
  throw new ShiftError(404, 'Комната не найдена. Проверьте код и учебную группу.', 'arena_missing');
}

function hasKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}

function isMode(mode: unknown): mode is RecordBook['mode'] {
  return mode === 'duel' || mode === 'cup' || mode === 'teams';
}

function parse(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const raw = value as Record<string, unknown>;
  const { action } = raw;
  if (action === 'create' || action === 'join') {
    if (!hasKeys(raw, ['action', 'requestId', action === 'create' ? 'mode' : 'code'])) invalid();
    const { mode, requestId } = raw;
    if (typeof requestId !== 'string' || !LEVEL_ONE_REQUEST_ID.test(requestId)) invalid();
    if (action === 'create') {
      if (!isMode(mode)) invalid();
      return { action, requestId, mode } as const;
    }
    return { action, requestId, code: codeOf(raw.code) } as const;
  }
  if ((action === 'leave' || action === 'cancelWaiting') && hasKeys(raw, ['action', 'code'])) return { action, code: codeOf(raw.code) } as const;
  if (action === 'answer' && hasKeys(raw, ['action', 'code', 'instanceId', 'answer'])) {
    const { instanceId, answer } = raw;
    if (typeof instanceId !== 'string' || !/^[a-f0-9]{32}$/.test(instanceId)) invalid();
    if (hasKeys(answer, ['value']) && typeof answer.value === 'number' && Number.isFinite(answer.value)) {
      return { action, code: codeOf(raw.code), instanceId, answer: { value: answer.value } } as const;
    }
    if (hasKeys(answer, ['choiceIndex']) && typeof answer.choiceIndex === 'number' && Number.isSafeInteger(answer.choiceIndex)) {
      return { action, code: codeOf(raw.code), instanceId, answer: { choiceIndex: answer.choiceIndex } } as const;
    }
  }
  return invalid();
}

function codeOf(value: unknown) {
  if (typeof value !== 'string' || !CODE.test(value.trim().toUpperCase())) invalid();
  return value.trim().toUpperCase();
}

async function persist(path: string, books: RecordBook[]) {
  const temp = path + '.' + randomUUID() + '.tmp';
  await mkdir(dirname(path), { recursive: true });
  const file = await open(temp, 'wx', 0o600);
  try {
    try {
      await file.writeFile(JSON.stringify({ version: 1, books }));
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temp, path);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** One server process owns the room journal. Never commit a move before durable storage. */
export class ArenaService {
  private readonly matches = new Map<string, ArenaMatch>();
  private bank!: Awaited<ReturnType<typeof arenaBank>>;
  private queue = Promise.resolve();
  private readonly now: () => number;

  constructor(private readonly options: Options) {
    this.now = options.now ?? Date.now;
  }

  async init() {
    this.bank = await arenaBank(this.options.contentRoot);
    let input: string;
    try { input = await readFile(this.options.storePath, 'utf8'); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    const { version, books } = JSON.parse(input);
    if (version !== 1 || !Array.isArray(books)) throw Error('Неизвестный формат журнала матчей');
    const seen = new Set<string>();
    const requestIds = new Set<string>();
    for (const book of books as RecordBook[]) {
      if (!CODE.test(book.code) || this.matches.has(book.code) || !book.groupId.trim() || !book.secret ||
        !isMode(book.mode) || !Array.isArray(book.moves) || !book.moves.length) {
        throw Error('Повреждён журнал матчей');
      }
      if (this.outdated(book, this.now())) continue;
      for (const move of book.moves) {
        if (move.action === 'create' || move.action === 'join') {
          const key = JSON.stringify([move.uid, move.requestId]);
          if (!move.player?.name || !LEVEL_ONE_REQUEST_ID.test(move.requestId) || requestIds.has(key)) {
            throw Error('Повреждена запись участника');
          }
          requestIds.add(key);
        }
      }
      const match = new ArenaMatch(book, this.bank);
      for (const { uid } of book.moves.filter(move => move.action === 'create' || move.action === 'join')) {
        if (match.seat(uid) === -1) continue;
        const key = JSON.stringify([book.groupId, uid]);
        if (seen.has(key)) throw Error('Участник зарегистрирован в нескольких комнатах');
        seen.add(key);
      }
      this.matches.set(book.code, match);
    }
  }

  handle(user: User, raw?: unknown) {
    // A previous room's disk flush must not turn an on-time answer into a timeout.
    const received = this.now();
    const result = this.queue.then(() => this.run(user, raw, received));
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  private outdated(book: RecordBook, at: number) {
    return at - book.moves.at(-1)!.at >= RETENTION_MS;
  }

  private newCode() {
    let code: string;
    do { code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''); }
    while (this.matches.has(code));
    return code;
  }

  private async run(user: User, raw: unknown, at: number) {
    requireLevelOnePlayer(user);
    if (!user.id || !user.roles.length || user.status !== 'active' || !user.groupId?.trim()) {
      throw new ShiftError(403, 'Для игры нужна активная учётная запись с учебной группой.', 'arena_group');
    }
    const { id: uid, groupId } = user;
    for (const [code, match] of this.matches) {
      if (this.outdated(match.book, at)) this.matches.delete(code);
    }
    const matches = [...this.matches.values()];
    const current = matches.find(m => m.book.groupId === groupId && m.seat(uid) >= 0);
    const snapshot = (match = current) => {
      match?.advance(at);
      return { serverNow: this.now(), room: match ? structuredClone(match.view(uid)) : null };
    };
    if (raw === undefined) return snapshot();
    const cmd = parse(raw);
    let book: RecordBook;
    let move: Move;
    if (cmd.action === 'create' || cmd.action === 'join') {
      let entries = 0;
      for (const { book: previous } of matches) {
        for (const entry of previous.moves) {
          if (entry.uid !== uid || (entry.action !== 'create' && entry.action !== 'join')) continue;
          entries++;
          if (entry.requestId !== cmd.requestId) continue;
          if (entry.action !== cmd.action || previous.groupId !== groupId ||
            (cmd.action === 'create' ? previous.mode !== cmd.mode : previous.code !== cmd.code)) {
            throw new ShiftError(409, 'Ключ запуска уже использован.', 'arena_request');
          }
          return snapshot();
        }
      }
      if (current) throw new ShiftError(409, 'Сначала выйдите из текущей комнаты.', 'arena_occupied');
      if (entries >= 64) throw new ShiftError(429, 'Слишком много входов за сутки. Попробуйте позже.', 'arena_limit');
      if (cmd.action === 'create') {
        book = { code: this.newCode(), groupId, mode: cmd.mode, secret: randomUUID(), revision: this.bank.revision, moves: [] };
      } else {
        const room = this.matches.get(cmd.code);
        if (!room || room.book.groupId !== groupId) missing();
        book = room.book;
        if (book.moves.some(m => m.uid === uid)) {
          throw new ShiftError(409, 'Вы вышли из этой игры. Начните новую.', 'arena_left');
        }
      }
      const player = { uid, name: user.displayName, avatar: user.avatar, portrait: user.avatarPortrait };
      move = { uid, at, action: cmd.action, requestId: cmd.requestId, player: structuredClone(player) };
    } else {
      if (!current || current.book.code !== cmd.code) {
        if (cmd.action !== 'answer' && !current) return snapshot();
        missing();
      }
      book = current.book;
      if (cmd.action !== 'answer') {
        // The last player can join after the confirmation dialog was opened.
        // Cancelling a seat must never forfeit an already started match.
        current.advance(at);
        if (cmd.action === 'cancelWaiting' && current.view(uid)?.status === 'active') {
          throw new ShiftError(409, 'Игра уже началась. Вы остались в игре.', 'arena_started');
        }
        move = { action: 'leave', uid, at };
      } else {
        const old = book.moves.find(m => m.action === 'answer' && m.uid === uid && m.instanceId === cmd.instanceId);
        if (old?.action === 'answer') {
          if (JSON.stringify(old.answer) !== JSON.stringify(cmd.answer)) {
            throw new ShiftError(409, 'Ответ уже принят.', 'arena_repeat');
          }
          return snapshot();
        }
        move = { action: 'answer', uid, at, instanceId: cmd.instanceId, answer: cmd.answer };
      }
    }
    const next = new ArenaMatch({ ...book, moves: [...book.moves, move] }, this.bank);
    const books = matches.filter(m => m.book.code !== book.code).map(m => m.book);
    await persist(this.options.storePath, [...books, next.book]);
    this.matches.set(book.code, next);
    return snapshot(next);
  }
}
