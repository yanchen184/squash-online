/**
 * Verifies the ES256 tickets issued by the game lobby (game.yanchen.app) against the lobby's
 * /.well-known/jwks.json. WebCrypto only, so it runs in Workers and in Node.
 */
import { NAME_MAX_LENGTH } from '../src/net/protocol';

export const GAME_ID = 'squash-online';

const MAX_TICKET_LENGTH = 4096;
const CLOCK_SKEW_SECONDS = 30;
const JWKS_TTL_MS = 10 * 60 * 1000;
const JWKS_MIN_REFRESH_MS = 60 * 1000;
const DEFAULT_NAME = '大廳玩家';
const TICKET_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const ACCOUNT_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;
const TICKET_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export class TicketError extends Error {
  override name = 'TicketError';
}

export interface LobbyAccount {
  readonly id: string;
  readonly name: string;
  readonly jti: string;
  readonly exp: number;
}

export interface PublicJwk {
  readonly kid?: string;
  readonly kty?: string;
  readonly crv?: string;
  readonly x?: string;
  readonly y?: string;
}

export type KeySource = (refresh?: boolean) => Promise<readonly PublicJwk[]>;

function base64UrlToBytes(segment: string): Uint8Array<ArrayBuffer> {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function decodeJson(segment: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)));
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object');
    return value as Record<string, unknown>;
  } catch {
    throw new TicketError('票證格式錯誤');
  }
}

/** Trims and cuts the lobby nickname to NAME_MAX_LENGTH characters (emoji count as one). */
export function displayName(name: unknown): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  return trimmed === '' ? DEFAULT_NAME : [...trimmed].slice(0, NAME_MAX_LENGTH).join('');
}

async function verifySignature(jwk: PublicJwk, signed: string, signature: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: jwk.x ?? '', y: jwk.y ?? '' }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, base64UrlToBytes(signature), new TextEncoder().encode(signed));
  } catch {
    return false;
  }
}

/** Throws TicketError (message is shown to the player) for anything that does not check out. */
export async function verifyTicket(
  ticket: unknown,
  opts: { readonly issuer: string; readonly audience: string; readonly keys: KeySource; readonly nowSeconds?: () => number },
): Promise<LobbyAccount> {
  if (typeof ticket !== 'string' || ticket.length > MAX_TICKET_LENGTH || !TICKET_PATTERN.test(ticket)) throw new TicketError('票證格式錯誤');
  const [head, body, signature] = ticket.split('.') as [string, string, string];
  const header = decodeJson(head);
  if (header.alg !== 'ES256') throw new TicketError('票證演算法不符');

  const matches = (key: PublicJwk): boolean => key.kid === header.kid && key.kty === 'EC' && key.crv === 'P-256';
  const jwk = (await opts.keys()).find(matches) ?? (await opts.keys(true)).find(matches);
  if (!jwk) throw new TicketError('找不到對應的大廳公鑰');
  if (!(await verifySignature(jwk, `${head}.${body}`, signature))) throw new TicketError('票證簽章無效');

  const p = decodeJson(body);
  const now = (opts.nowSeconds ?? (() => Math.floor(Date.now() / 1000)))();
  if (p.iss !== opts.issuer) throw new TicketError('票證簽發者不符');
  const audiences = Array.isArray(p.aud) ? p.aud : [p.aud];
  if (!audiences.includes(opts.audience)) throw new TicketError('票證不是給這款遊戲的');
  if (typeof p.exp !== 'number' || p.exp + CLOCK_SKEW_SECONDS < now) throw new TicketError('票證已過期，請重新整理');
  if (typeof p.iat === 'number' && p.iat - CLOCK_SKEW_SECONDS > now) throw new TicketError('票證時間無效');
  if (typeof p.sub !== 'string' || !ACCOUNT_ID_PATTERN.test(p.sub)) throw new TicketError('票證帳號格式不符');
  if (typeof p.jti !== 'string' || !TICKET_ID_PATTERN.test(p.jti)) throw new TicketError('票證編號格式不符');
  return { id: p.sub, name: displayName(p.name), jti: p.jti, exp: p.exp };
}

/** Fetches the lobby keys and caches them for 10 minutes; a forced refresh is still limited to once a minute. */
export function jwksSource(origin: string, fetcher: (url: string) => Promise<Response> = (url) => fetch(url), clock: () => number = () => Date.now()): KeySource {
  let cache: { keys: readonly PublicJwk[]; expiresAt: number; fetchedAt: number } | null = null;
  return async (refresh = false) => {
    const now = clock();
    if (cache && (refresh ? now - cache.fetchedAt < JWKS_MIN_REFRESH_MS : cache.expiresAt > now)) return cache.keys;
    let response: Response;
    try {
      response = await fetcher(`${origin}/.well-known/jwks.json`);
    } catch {
      throw new TicketError('無法取得大廳公鑰（連線失敗）');
    }
    if (!response.ok) throw new TicketError(`無法取得大廳公鑰（HTTP ${response.status}）`);
    const keys = ((await response.json().catch(() => null)) as { keys?: unknown } | null)?.keys;
    if (!Array.isArray(keys)) throw new TicketError('無法取得大廳公鑰（格式錯誤）');
    cache = { keys: keys as PublicJwk[], expiresAt: now + JWKS_TTL_MS, fetchedAt: now };
    return cache.keys;
  };
}

const verifiers = new Map<string, (ticket: unknown) => Promise<LobbyAccount>>();

/** One verifier (and JWKS cache) per lobby origin and game id per isolate. */
export function lobbyVerifier(origin: string, audience: string = GAME_ID): (ticket: unknown) => Promise<LobbyAccount> {
  const issuer = origin.replace(/\/+$/, '');
  const key = `${issuer} ${audience}`;
  let verify = verifiers.get(key);
  if (!verify) {
    const keys = jwksSource(issuer);
    verify = (ticket) => verifyTicket(ticket, { issuer, audience, keys });
    verifiers.set(key, verify);
  }
  return verify;
}

/** `used` maps ticket id → expiry (seconds). Returns the new map, or null when the ticket was already used. */
export function consumeTicketId(used: Readonly<Record<string, number>>, jti: string, exp: number, nowSeconds: number): Record<string, number> | null {
  if (Object.hasOwn(used, jti)) return null;
  const live = Object.fromEntries(Object.entries(used).filter(([, e]) => e + CLOCK_SKEW_SECONDS >= nowSeconds));
  return { ...live, [jti]: exp };
}
