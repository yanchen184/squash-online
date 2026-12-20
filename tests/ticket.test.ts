import { describe, expect, it } from 'vitest';
import { verifyTicket, type PublicJwk } from '../worker/ticket';

const ISSUER = 'https://game.yanchen.app';
const NOW = 1_800_000_000;

function b64url(bytes: Uint8Array | string): string {
  const raw = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
  return Buffer.from(raw).toString('base64url');
}

async function issuer(): Promise<{ sign: (claims: Record<string, unknown>) => Promise<string>; keys: () => Promise<readonly PublicJwk[]> }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' } as PublicJwk;
  return {
    keys: async () => [jwk],
    sign: async (claims) => {
      const signed = `${b64url(JSON.stringify({ alg: 'ES256', kid: 'k1', typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}`;
      const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(signed));
      return `${signed}.${b64url(new Uint8Array(sig))}`;
    },
  };
}

const claims = (aud: string) => ({ iss: ISSUER, aud, sub: 'acc-1', name: '騎士A', jti: 'j1', iat: NOW, exp: NOW + 60 });

describe('lobby ticket audience', () => {
  it('accepts a ticket issued for the game it is verified for', async () => {
    const lobby = await issuer();
    const account = await verifyTicket(await lobby.sign(claims('squash-unity')), { issuer: ISSUER, audience: 'squash-unity', keys: lobby.keys, nowSeconds: () => NOW });
    expect(account).toEqual({ id: 'acc-1', name: '騎士A', jti: 'j1', exp: NOW + 60 });
  });

  it('rejects a ticket issued for another game', async () => {
    const lobby = await issuer();
    const ticket = await lobby.sign(claims('squash-online'));
    await expect(verifyTicket(ticket, { issuer: ISSUER, audience: 'squash-unity', keys: lobby.keys, nowSeconds: () => NOW })).rejects.toThrow('票證不是給這款遊戲的');
  });
});
