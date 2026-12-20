import type { TicketLedger } from './ledger';
import { GAME_ID, lobbyVerifier, TicketError, type LobbyAccount } from './ticket';

/** The bindings ticket redemption needs; both the web worker and the Unity worker provide them. */
export interface TicketEnv {
  readonly LOBBY_ORIGIN: string;
  readonly LEDGER: DurableObjectNamespace<TicketLedger>;
}

/** Verifies a lobby ticket issued for `audience` and spends its id. Throws TicketError when it is invalid or already used. */
export async function redeemTicket(env: TicketEnv, ticket: unknown, audience: string = GAME_ID): Promise<LobbyAccount> {
  const account = await lobbyVerifier(env.LOBBY_ORIGIN, audience)(ticket);
  const ledger = env.LEDGER.get(env.LEDGER.idFromName(account.id));
  if (!(await ledger.consume(account.jti, account.exp))) throw new TicketError('票證已經用過，請重新取得');
  return account;
}
