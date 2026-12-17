import { RECONNECT_GRACE_MS, type ClientMessage, type ServerMessage } from '../net/protocol';
import type { Lobby } from './lobby';

const FATAL_CLOSE = new Set([4000, 4001, 4002, 4003]);
const RETRY_MS = 1000;
const PING_MS = 2000;

export interface ClientEvents {
  message(msg: ServerMessage): void;
  /** Connection state for the UI: 'open' after the socket opens, 'retrying' while reconnecting. */
  status(s: 'open' | 'retrying'): void;
  /** The connection cannot continue (rejected, replaced, or no reconnect within the grace period). */
  fatal(reason: string): void;
}

function wsUrl(code: string): string {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/api/rooms/${encodeURIComponent(code)}/ws`;
}

/** WebSocket to one room. Every (re)connection sends a fresh one-time ticket. */
export class RoomClient {
  private ws: WebSocket | null = null;
  /** The server accepted this socket's hello (a welcome arrived). */
  private joined = false;
  private closed = false;
  private lostAt = 0;
  private pingTimer = 0;
  private retryTimer = 0;
  /** Round-trip time in ms from the last pong; -1 before the first. */
  rtt = -1;

  constructor(private readonly lobby: Lobby, readonly code: string, private readonly on: ClientEvents) {}

  async connect(): Promise<void> {
    let ticket: string;
    try {
      ticket = await this.lobby.ticket();
    } catch (e) {
      this.failOrRetry(e instanceof Error ? e.message : '取不到登入票證');
      return;
    }
    if (this.closed) return;
    const ws = new WebSocket(wsUrl(this.code));
    this.ws = ws;
    this.joined = false;
    ws.addEventListener('open', () => {
      ws.send(JSON.stringify({ t: 'hello', ticket } satisfies ClientMessage));
      this.lostAt = 0;
      this.on.status('open');
      window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.send({ t: 'ping', c: performance.now() }), PING_MS);
      this.send({ t: 'ping', c: performance.now() });
    });
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') return;
      let msg: ServerMessage;
      try {
        msg = JSON.parse(ev.data) as ServerMessage;
      } catch {
        return;
      }
      if (msg.t === 'pong') this.rtt = performance.now() - msg.c;
      if (msg.t === 'welcome') this.joined = true;
      this.on.message(msg);
    });
    ws.addEventListener('close', (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.joined = false;
      window.clearInterval(this.pingTimer);
      if (this.closed) return;
      if (FATAL_CLOSE.has(ev.code)) {
        this.closed = true;
        this.on.fatal(ev.reason || '連線被伺服器關閉');
        return;
      }
      this.failOrRetry('連線中斷');
    });
  }

  private failOrRetry(reason: string): void {
    if (this.closed) return;
    const now = Date.now();
    if (this.lostAt === 0) this.lostAt = now;
    if (now - this.lostAt > RECONNECT_GRACE_MS) {
      this.closed = true;
      this.on.fatal(`${reason}，超過 ${RECONNECT_GRACE_MS / 1000} 秒未恢復`);
      return;
    }
    this.on.status('retrying');
    window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => void this.connect(), RETRY_MS);
  }

  send(msg: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** True once the server has accepted this connection; inputs are only sent then. */
  get open(): boolean {
    return this.joined && this.ws?.readyState === WebSocket.OPEN;
  }

  /** Test hook: drops the socket as a network failure would, then reconnects. */
  dropForTest(): void {
    this.ws?.close(3000, 'test drop');
  }

  close(): void {
    this.closed = true;
    window.clearInterval(this.pingTimer);
    window.clearTimeout(this.retryTimer);
    this.ws?.close(1000, 'bye');
    this.ws = null;
  }
}
