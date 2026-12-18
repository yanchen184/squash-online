import { INPUT_MASK } from '../sim/input';
import type { MatchState, Side } from '../sim/types';
import type { WeatherId } from '../game/weather';
import { type CharacterId, isCharacterId } from '../game/characters';

export const PROTOCOL_VERSION = 3;
/** The server sends a snapshot every this many ticks. */
export const SNAPSHOT_EVERY = 2;
/** Inputs the server keeps queued per player before dropping the oldest. */
export const INPUT_QUEUE_CAP = 6;
/** Inputs a client may send in one message. */
export const MAX_INPUT_BATCH = 12;
export const RECONNECT_GRACE_MS = 30_000;
/** Ticks the room holds a new match while both clients show the versus screen. */
export const VS_INTRO_TICKS = 300;
export const ROOM_CODE_LENGTH = 4;
/** Room code alphabet without look-alike characters (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const NAME_MAX_LENGTH = 12;
/** A socket that has not sent a valid ticket within this time is closed. */
export const HELLO_TIMEOUT_MS = 5_000;
/** Message rate limit per socket: burst size and refill per second. */
export const MESSAGE_BURST = 240;
export const MESSAGES_PER_SECOND = 150;
/** Invalid or throttled messages tolerated before the socket is closed. */
export const MAX_STRIKES = 20;

export interface SeatInfo {
  name: string;
  character: CharacterId;
  ready: boolean;
  connected: boolean;
}

export type RoomPhase = 'lobby' | 'playing' | 'result';

export type ClientMessage =
  | { t: 'hello'; ticket: string }
  | { t: 'ready'; ready: boolean }
  | { t: 'pick'; character: CharacterId }
  | { t: 'config'; bestOf: 1 | 3 }
  | { t: 'input'; seq: number; bits: number[] }
  | { t: 'rematch' }
  | { t: 'ping'; c: number };

export type ServerMessage =
  | { t: 'welcome'; seat: Side; code: string }
  | { t: 'lobby'; phase: RoomPhase; seats: [SeatInfo | null, SeatInfo | null]; bestOf: 1 | 3; host: Side }
  | { t: 'start'; seed: number; bestOf: 1 | 3; speed: number; weather: WeatherId; characters: [CharacterId, CharacterId]; intro: number }
  | { t: 'state'; ack: [number, number]; last: [number, number]; paused: boolean; state: MatchState }
  | { t: 'peer'; seat: Side; connected: boolean; graceMs: number }
  | { t: 'result'; winner: Side; reason: 'score' | 'forfeit' }
  | { t: 'pong'; c: number }
  | { t: 'error'; code: string };

export function isRoomCode(value: unknown): value is string {
  if (typeof value !== 'string' || value.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of value) if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  return true;
}

/** Validates an untrusted client message; returns null when it does not match the protocol. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > 8192) return null;
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object') return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'hello':
      if (typeof o.ticket !== 'string' || o.ticket.length > 4096) return null;
      return { t: 'hello', ticket: o.ticket };
    case 'ready':
      return typeof o.ready === 'boolean' ? { t: 'ready', ready: o.ready } : null;
    case 'pick':
      return isCharacterId(o.character) ? { t: 'pick', character: o.character } : null;
    case 'config':
      return o.bestOf === 1 || o.bestOf === 3 ? { t: 'config', bestOf: o.bestOf } : null;
    case 'input': {
      if (!Number.isSafeInteger(o.seq) || (o.seq as number) < 0) return null;
      if (!Array.isArray(o.bits) || o.bits.length === 0 || o.bits.length > MAX_INPUT_BATCH) return null;
      if (!o.bits.every((b) => Number.isInteger(b) && b >= 0 && b <= INPUT_MASK)) return null;
      return { t: 'input', seq: o.seq as number, bits: o.bits as number[] };
    }
    case 'rematch':
      return { t: 'rematch' };
    case 'ping':
      return typeof o.c === 'number' && Number.isFinite(o.c) ? { t: 'ping', c: o.c } : null;
    default:
      return null;
  }
}

export function randomRoomCode(random: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32): string {
  let code = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  return code;
}

/** Token bucket. */
export class RateLimiter {
  private tokens: number;
  private last: number;

  constructor(private readonly burst: number, private readonly perSecond: number, now: number) {
    this.tokens = burst;
    this.last = now;
  }

  take(now: number): boolean {
    this.tokens = Math.min(this.burst, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}
