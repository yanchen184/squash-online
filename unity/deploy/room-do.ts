import { DurableObject } from 'cloudflare:workers';
import { MAX_STRIKES, MESSAGE_BURST, MESSAGES_PER_SECOND, parseClientMessage, RateLimiter, type ServerMessage, VS_INTRO_TICKS } from '../../src/net/protocol';
import { JOIN_ERROR_TEXT, RoomCore, type Outgoing } from '../../src/net/room';
import type { Side } from '../../src/sim/types';
import { redeemTicket } from '../../worker/auth';
import { TicketError, type LobbyAccount } from '../../worker/ticket';
import { UNITY_GAME_ID, type Env } from './env';

const META_KEY = 'meta';
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const FRAME_MS = 1000 / 60;
const MAX_CATCHUP_TICKS = 8;
/** A socket that has not sent a valid hello within this time is closed. */
const HELLO_TIMEOUT_MS = 5_000;
/** Clients ping every second; a socket silent for this long is treated as disconnected. */
const SILENCE_MS = 4_000;
const SILENCE_CHECK_MS = 1_000;

export const CLOSE = { replaced: 4000, unauthorized: 4001, rateLimited: 4002, rejected: 4003, silent: 4004 } as const;

interface Meta {
  readonly code: string;
  readonly expiresAt: number;
}

interface Conn {
  accountId: string | null;
  /** A hello is being verified; other messages are dropped until it finishes. */
  authing: boolean;
  seat: Side | null;
  readonly limiter: RateLimiter;
  strikes: number;
  lastSeen: number;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

/** One room: the same authoritative RoomCore as the web version; players join with lobby tickets. */
export class RoomDO extends DurableObject<Env> {
  private room: RoomCore | null = null;
  private readonly conns = new Map<WebSocket, Conn>();
  private loop: ReturnType<typeof setInterval> | null = null;
  private watch: ReturnType<typeof setInterval> | null = null;
  private lastFrame = 0;
  private budget = 0;

  async init(code: string): Promise<boolean> {
    const existing = await this.ctx.storage.get<Meta>(META_KEY);
    if (existing && existing.expiresAt > Date.now()) return false;
    const meta: Meta = { code, expiresAt: Date.now() + ROOM_TTL_MS };
    await this.ctx.storage.put(META_KEY, meta);
    await this.ctx.storage.setAlarm(meta.expiresAt);
    return true;
  }

  async alarm(): Promise<void> {
    for (const ws of this.conns.keys()) ws.close(1001, '房間已過期');
    this.conns.clear();
    this.stopLoop();
    this.stopWatch();
    this.room = null;
    await this.ctx.storage.deleteAll();
  }

  async fetch(request: Request): Promise<Response> {
    const meta = await this.ctx.storage.get<Meta>(META_KEY);
    if (!meta || meta.expiresAt < Date.now()) return json(404, { error: '找不到這個房間' });
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json(426, { error: '需要 WebSocket' });
    this.room ??= new RoomCore(meta.code, 1, 'clear', VS_INTRO_TICKS);
    const { 0: client, 1: server } = new WebSocketPair();
    server.accept();
    this.attach(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  private attach(ws: WebSocket): void {
    const conn: Conn = { accountId: null, authing: false, seat: null, limiter: new RateLimiter(MESSAGE_BURST, MESSAGES_PER_SECOND, Date.now()), strikes: 0, lastSeen: Date.now() };
    this.conns.set(ws, conn);
    ws.addEventListener('message', (e) => this.onMessage(ws, conn, e.data));
    ws.addEventListener('close', () => this.onClose(ws, conn));
    ws.addEventListener('error', () => this.onClose(ws, conn));
    this.ensureWatch();
  }

  private sendTo(ws: WebSocket, msg: ServerMessage): void {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      this.onClose(ws, this.conns.get(ws));
    }
  }

  private deliver(out: readonly Outgoing[]): void {
    for (const { to, msg } of out) {
      const text = JSON.stringify(msg);
      for (const [ws, c] of this.conns) {
        if (c.seat === null || (to !== 'all' && to !== c.seat)) continue;
        try {
          ws.send(text);
        } catch {
          this.onClose(ws, c);
        }
      }
    }
  }

  private strike(ws: WebSocket, conn: Conn, code: string): void {
    conn.strikes += 1;
    if (conn.strikes > MAX_STRIKES) ws.close(CLOSE.rateLimited, '訊息太多或格式錯誤');
    else this.sendTo(ws, { t: 'error', code });
  }

  private onMessage(ws: WebSocket, conn: Conn, data: unknown): void {
    conn.lastSeen = Date.now();
    if (!conn.limiter.take(conn.lastSeen)) return this.strike(ws, conn, 'rate-limited');
    const msg = parseClientMessage(data);
    if (!msg) return this.strike(ws, conn, 'bad-message');
    if (msg.t === 'ping') return this.sendTo(ws, { t: 'pong', c: msg.c });
    if (msg.t === 'hello') {
      void this.hello(ws, conn, msg.ticket);
      return;
    }
    if (conn.authing) return;
    const room = this.room;
    if (!conn.accountId || !room) {
      ws.close(CLOSE.unauthorized, '請先登入');
      return;
    }
    const id = conn.accountId;
    switch (msg.t) {
      case 'ready':
        this.deliver(room.setReady(id, msg.ready, crypto.getRandomValues(new Uint32Array(1))[0]! >>> 1));
        if (room.phase === 'playing') this.ensureLoop();
        return;
      case 'pick':
        return this.deliver(room.pick(id, msg.character));
      case 'config':
        return this.deliver(room.configure(id, msg.bestOf));
      case 'input':
        return room.input(id, msg.seq, msg.bits);
      case 'rematch':
        return this.deliver(room.rematch(id));
    }
  }

  private async hello(ws: WebSocket, conn: Conn, ticket: string): Promise<void> {
    if (conn.accountId || conn.authing) return this.strike(ws, conn, 'bad-message');
    let account: LobbyAccount;
    conn.authing = true;
    try {
      account = await redeemTicket(this.env, ticket, UNITY_GAME_ID);
    } catch (error) {
      if (!(error instanceof TicketError)) throw error;
      ws.close(CLOSE.unauthorized, error.message.slice(0, 100));
      return;
    } finally {
      conn.authing = false;
    }
    const room = this.room;
    if (!room || !this.conns.has(ws)) return;
    for (const [other, c] of this.conns) {
      if (other !== ws && c.accountId === account.id) {
        c.accountId = null;
        c.seat = null;
        other.close(CLOSE.replaced, '已在其他地方連線');
      }
    }
    const joined = room.join(account.id, account.name);
    if ('error' in joined) {
      this.sendTo(ws, { t: 'error', code: joined.error });
      ws.close(CLOSE.rejected, JOIN_ERROR_TEXT[joined.error]);
      return;
    }
    conn.accountId = account.id;
    conn.seat = joined.seat;
    this.deliver(joined.out);
    if (room.phase === 'playing') this.ensureLoop();
  }

  private onClose(ws: WebSocket, conn: Conn | undefined): void {
    if (!conn || !this.conns.delete(ws)) return;
    if (conn.accountId && this.room) this.deliver(this.room.leave(conn.accountId, Date.now()));
    if (this.conns.size === 0) this.stopWatch();
  }

  /** Closes sockets that sent no hello in time or went silent (a cut network does not always close the socket). */
  private ensureWatch(): void {
    if (this.watch) return;
    this.watch = setInterval(() => {
      const now = Date.now();
      for (const [ws, c] of this.conns) {
        const limit = c.accountId || c.authing ? SILENCE_MS : HELLO_TIMEOUT_MS;
        if (now - c.lastSeen < limit) continue;
        this.onClose(ws, c);
        try {
          ws.close(CLOSE.silent, c.accountId ? '連線逾時' : '沒有收到 hello');
        } catch {
          // The socket is already gone.
        }
      }
    }, SILENCE_CHECK_MS);
  }

  private stopWatch(): void {
    if (this.watch) clearInterval(this.watch);
    this.watch = null;
  }

  private ensureLoop(): void {
    if (this.loop) return;
    this.lastFrame = Date.now();
    this.budget = 0;
    this.loop = setInterval(() => this.frame(), FRAME_MS);
  }

  private stopLoop(): void {
    if (this.loop) clearInterval(this.loop);
    this.loop = null;
  }

  private frame(): void {
    const room = this.room;
    if (!room || room.phase !== 'playing') {
      this.stopLoop();
      return;
    }
    const now = Date.now();
    this.budget = Math.min(this.budget + (now - this.lastFrame) / FRAME_MS, MAX_CATCHUP_TICKS);
    this.lastFrame = now;
    while (this.budget >= 1 && room.phase === 'playing') {
      this.budget -= 1;
      this.deliver(room.tick(now));
    }
  }
}
