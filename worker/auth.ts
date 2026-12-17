import type { Env } from './env';
import { lobbyVerifier, TicketError, type LobbyAccount } from './ticket';

/** Verifies a lobby ticket and spends its id. Throws TicketError when it is invalid or already used. */
export async function redeemTicket(env: Env, ticket: unknown): Promise<LobbyAccount> {
  const account = await lobbyVerifier(env.LOBBY_ORIGIN)(ticket);
  const ledger = env.LEDGER.get(env.LEDGER.idFromName(account.id));
  if (!(await ledger.consume(account.jti, account.exp))) throw new TicketError('票證已經用過，請重新取得');
  return account;
}
