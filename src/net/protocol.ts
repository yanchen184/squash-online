import type { MatchState, Side } from '../sim/types';

export const PROTOCOL_VERSION = 1;
/** The server sends a snapshot every this many ticks. */
export const SNAPSHOT_EVERY = 2;
/** Inputs the server keeps queued per player before dropping the oldest. */
export const INPUT_QUEUE_CAP = 6;
/** Inputs a client may send in one message. */
export const MAX_INPUT_BATCH = 12;
export const RECONNECT_GRACE_MS = 15_000;
export const ROOM_CODE_LENGTH = 4;
/** Room code alphabet without look-alike characters (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface SeatInfo {
  name: string;
  ready: boolean;
  connected: boolean;
}

export type RoomPhase = 'lobby' | 'playing' | 'result';

export type ClientMessage =
  | { t: 'hello'; ticket: string; resume?: string }
  | { t: 'ready'; ready: boolean }
  | { t: 'config'; bestOf: 1 | 3 }
  | { t: 'input'; seq: number; bits: number[] }
  | { t: 'rematch' }
  | { t: 'ping'; c: number };

export type ServerMessage =
  | { t: 'welcome'; seat: Side; code: string; resume: string }
  | { t: 'lobby'; phase: RoomPhase; seats: [SeatInfo | null, SeatInfo | null]; bestOf: 1 | 3; host: Side }
  | { t: 'start'; seed: number; bestOf: 1 | 3 }
  | { t: 'state'; ack: [number, number]; last: [number, number]; state: MatchState }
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
  if (typeof raw !== 'string' || raw.length > 4096) return null;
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
      if (typeof o.ticket !== 'string' || o.ticket.length > 2048) return null;
      if (o.resume !== undefined && (typeof o.resume !== 'string' || o.resume.length > 64)) return null;
      return { t: 'hello', ticket: o.ticket, resume: o.resume as string | undefined };
    case 'ready':
      return typeof o.ready === 'boolean' ? { t: 'ready', ready: o.ready } : null;
    case 'config':
      return o.bestOf === 1 || o.bestOf === 3 ? { t: 'config', bestOf: o.bestOf } : null;
    case 'input': {
      if (!Number.isSafeInteger(o.seq) || (o.seq as number) < 0) return null;
      if (!Array.isArray(o.bits) || o.bits.length === 0 || o.bits.length > MAX_INPUT_BATCH) return null;
      if (!o.bits.every((b) => Number.isInteger(b) && b >= 0 && b <= 31)) return null;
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
