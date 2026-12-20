import type { TicketLedger } from '../../worker/ledger';
import type { RoomDO } from './room-do';

/** Game id of the Unity version in the lobby; lobby tickets for it carry this audience. */
export const UNITY_GAME_ID = 'squash-unity';

export interface Env {
  readonly ASSETS: Fetcher;
  readonly ROOMS: DurableObjectNamespace<RoomDO>;
  readonly LEDGER: DurableObjectNamespace<TicketLedger>;
  /** Lobby that issues tickets, e.g. https://game.yanchen.app. */
  readonly LOBBY_ORIGIN: string;
}
