import { DurableObject } from 'cloudflare:workers';
import { consumeTicketId } from './ticket';

const USED_KEY = 'used';

/** One per lobby account: remembers ticket ids already used so a ticket works only once. */
export class TicketLedger extends DurableObject {
  async consume(jti: string, exp: number): Promise<boolean> {
    const used = (await this.ctx.storage.get<Record<string, number>>(USED_KEY)) ?? {};
    const next = consumeTicketId(used, jti, exp, Math.floor(Date.now() / 1000));
    if (!next) return false;
    await this.ctx.storage.put(USED_KEY, next);
    return true;
  }
}
