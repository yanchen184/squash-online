import type { WeatherId } from '../game/weather';
import { type CharacterId, DEFAULT_CHARACTER, lineupStyles } from '../game/characters';
import { createMatch, forfeitMatch, isOver, step } from '../sim/match';
import type { MatchState, Side } from '../sim/types';
import { InputQueue } from './inputQueue';
import { RECONNECT_GRACE_MS, SNAPSHOT_EVERY, type RoomPhase, type SeatInfo, type ServerMessage } from './protocol';

export interface Seat {
  readonly id: string;
  readonly name: string;
  character: CharacterId;
  ready: boolean;
  connected: boolean;
  /** Time the player disconnected during a match, null while connected. */
  leftAt: number | null;
}

export type JoinError = 'full' | 'started';

/** Message for one seat (`to`) or for everybody (`to: 'all'`). */
export interface Outgoing {
  readonly to: Side | 'all';
  readonly msg: ServerMessage;
}

export const JOIN_ERROR_TEXT: Record<JoinError, string> = {
  full: '房間已滿',
  started: '比賽已經開始',
};

/**
 * Authoritative room state, independent of sockets. Every method returns the messages to send.
 * While a seated player is disconnected the match is paused; after RECONNECT_GRACE_MS that player forfeits.
 */
export class RoomCore {
  phase: RoomPhase = 'lobby';
  seats: [Seat | null, Seat | null] = [null, null];
  bestOf: 1 | 3 = 3;
  host: Side = 0;
  match: MatchState | null = null;
  queues: [InputQueue, InputQueue] = [new InputQueue(), new InputQueue()];
  result: { winner: Side; reason: 'score' | 'forfeit' } | null = null;
  private rematchVotes: [boolean, boolean] = [false, false];
  /** Ticks left before the match starts stepping, while both clients show the versus screen. */
  private introLeft = 0;

  constructor(readonly code: string, readonly speed = 1, readonly weather: WeatherId = 'clear', readonly introTicks = 0) {}

  seatOf(id: string): Side | null {
    if (this.seats[0]?.id === id) return 0;
    if (this.seats[1]?.id === id) return 1;
    return null;
  }

  join(id: string, name: string): { seat: Side; out: Outgoing[] } | { error: JoinError } {
    const existing = this.seatOf(id);
    if (existing !== null) {
      const seat = this.seats[existing]!;
      seat.connected = true;
      seat.leftAt = null;
      this.queues[existing].reset();
      const out = [...this.welcome(existing), ...this.peer(existing)];
      if (this.phase === 'playing' && this.match) out.push({ ...this.stateMsg(), to: (1 - existing) as Side });
      return { seat: existing, out };
    }
    if (this.phase !== 'lobby') return { error: 'started' };
    const free = this.seats[0] === null ? 0 : this.seats[1] === null ? 1 : null;
    if (free === null) return { error: 'full' };
    this.seats[free] = { id, name, character: DEFAULT_CHARACTER, ready: false, connected: true, leftAt: null };
    const other = (1 - free) as Side;
    if (this.seats[other] === null) this.host = free;
    return { seat: free, out: this.welcome(free) };
  }

  leave(id: string, now: number): Outgoing[] {
    const side = this.seatOf(id);
    if (side === null) return [];
    if (this.phase === 'lobby') {
      this.seats[side] = null;
      for (const s of this.seats) if (s) s.ready = false;
      const other = (1 - side) as Side;
      if (this.seats[other]) this.host = other;
      return [this.lobbyMsg()];
    }
    const seat = this.seats[side]!;
    seat.connected = false;
    seat.leftAt = now;
    this.queues[side].reset();
    const out = [...this.peer(side), this.lobbyMsg()];
    if (this.phase === 'playing' && this.match) out.push(this.stateMsg());
    return out;
  }

  setReady(id: string, ready: boolean, seed: number): Outgoing[] {
    const side = this.seatOf(id);
    if (side === null || this.phase !== 'lobby') return [];
    this.seats[side]!.ready = ready;
    const out: Outgoing[] = [];
    if (this.seats.every((s) => s?.ready && s.connected)) out.push(...this.start(seed));
    return [this.lobbyMsg(), ...out];
  }

  /** 選角只在大廳、且還沒按準備時有效；比賽中角色固定 */
  pick(id: string, character: CharacterId): Outgoing[] {
    const side = this.seatOf(id);
    if (side === null || this.phase !== 'lobby') return [];
    const seat = this.seats[side]!;
    if (seat.ready || seat.character === character) return [];
    seat.character = character;
    return [this.lobbyMsg()];
  }

  configure(id: string, bestOf: 1 | 3): Outgoing[] {
    if (this.seatOf(id) !== this.host || this.phase !== 'lobby') return [];
    this.bestOf = bestOf;
    return [this.lobbyMsg()];
  }

  input(id: string, seq: number, bits: readonly number[]): void {
    const side = this.seatOf(id);
    if (side === null || this.phase !== 'playing') return;
    this.queues[side].push(seq, bits);
  }

  rematch(id: string): Outgoing[] {
    const side = this.seatOf(id);
    if (side === null || this.phase !== 'result') return [];
    this.rematchVotes[side] = true;
    if (!this.rematchVotes[0] || !this.rematchVotes[1]) return [];
    this.phase = 'lobby';
    this.match = null;
    this.result = null;
    this.rematchVotes = [false, false];
    for (const s of this.seats) if (s) s.ready = false;
    return [this.lobbyMsg()];
  }

  get paused(): boolean {
    return this.introLeft > 0 || this.seats.some((s) => s !== null && !s.connected);
  }

  /** Advances one tick. */
  tick(now: number): Outgoing[] {
    if (this.phase !== 'playing' || !this.match) return [];
    const gone = this.seats.findIndex((s) => s !== null && s.leftAt !== null && now - s.leftAt >= RECONNECT_GRACE_MS);
    if (gone !== -1) {
      const winner = (1 - gone) as Side;
      this.match = forfeitMatch(this.match, winner);
      return this.finish(winner, 'forfeit');
    }
    if (this.introLeft > 0) {
      this.introLeft -= 1;
      return this.introLeft === 0 ? [this.stateMsg()] : [];
    }
    if (this.paused) return [];
    this.match = step(this.match, [this.queues[0].take(), this.queues[1].take()]);
    const out: Outgoing[] = [];
    if (this.match.tick % SNAPSHOT_EVERY === 0 || this.match.events.length > 0) out.push(this.stateMsg());
    if (isOver(this.match)) out.push(...this.finish(this.match.score.winner as Side, 'score'));
    return out;
  }

  stateMsg(): Outgoing {
    return {
      to: 'all',
      msg: {
        t: 'state',
        ack: [this.queues[0].ack, this.queues[1].ack],
        last: [this.queues[0].lastBits, this.queues[1].lastBits],
        paused: this.paused,
        state: this.match!,
      },
    };
  }

  lobbyMsg(): Outgoing {
    const info = (s: Seat | null): SeatInfo | null => (s ? { name: s.name, character: s.character, ready: s.ready, connected: s.connected } : null);
    return { to: 'all', msg: { t: 'lobby', phase: this.phase, seats: [info(this.seats[0]), info(this.seats[1])], bestOf: this.bestOf, host: this.host } };
  }

  private start(seed: number): Outgoing[] {
    this.phase = 'playing';
    this.result = null;
    this.queues = [new InputQueue(), new InputQueue()];
    this.match = createMatch({ mode: 'match', bestOf: this.bestOf, seed, firstServer: (seed & 1) as Side, styles: lineupStyles(this.lineup()) });
    this.introLeft = this.introTicks;
    const out: Outgoing[] = [{ to: 'all', msg: this.startMsg(seed) }];
    if (this.introLeft > 0) out.push(this.stateMsg());
    return out;
  }

  private lineup(): [CharacterId, CharacterId] {
    const character = (side: Side): CharacterId => this.seats[side]?.character ?? DEFAULT_CHARACTER;
    return [character(0), character(1)];
  }

  private startMsg(seed: number): ServerMessage {
    return { t: 'start', seed, bestOf: this.bestOf, speed: this.speed, weather: this.weather, characters: this.lineup(), intro: this.introLeft };
  }

  private finish(winner: Side, reason: 'score' | 'forfeit'): Outgoing[] {
    this.phase = 'result';
    this.result = { winner, reason };
    this.rematchVotes = [false, false];
    return [this.stateMsg(), { to: 'all', msg: { t: 'result', winner, reason } }, this.lobbyMsg()];
  }

  private welcome(seat: Side): Outgoing[] {
    const out: Outgoing[] = [{ to: seat, msg: { t: 'welcome', seat, code: this.code } }, this.lobbyMsg()];
    if (this.phase !== 'lobby' && this.match) {
      out.push({ to: seat, msg: this.startMsg(0) });
      out.push({ ...this.stateMsg(), to: seat });
    }
    if (this.result) out.push({ to: seat, msg: { t: 'result', ...this.result } });
    return out;
  }

  private peer(seat: Side): Outgoing[] {
    const s = this.seats[seat]!;
    return [{ to: 'all', msg: { t: 'peer', seat, connected: s.connected, graceMs: RECONNECT_GRACE_MS } }];
  }
}
