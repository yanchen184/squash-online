import type { RoomDO } from './room-do';
import type { TicketLedger } from './ledger';

export interface Env {
  readonly ASSETS: Fetcher;
  readonly ROOMS: DurableObjectNamespace<RoomDO>;
  readonly LEDGER: DurableObjectNamespace<TicketLedger>;
  /** Lobby that issues tickets, e.g. https://game.yanchen.app. */
  readonly LOBBY_ORIGIN: string;
  /** Simulation ticks per 1/60 s. "1" in production; local end-to-end tests raise it. */
  readonly SPEED?: string;
}

export const speedOf = (env: Env): number => {
  const n = Number(env.SPEED ?? '1');
  return Number.isInteger(n) && n >= 1 && n <= 16 ? n : 1;
};
