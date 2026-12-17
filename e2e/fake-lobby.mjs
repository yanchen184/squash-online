// Local stand-in for the game.yanchen.app lobby used by the online e2e tests.
// Serves an ES256 JWKS, a ticket endpoint and an SDK module with the same exports as /sdk/yc-game-auth.js.
// The signed-in user is read from localStorage key `fake-lobby-user` ({"id","name"}) on the game page.
import { createServer } from 'node:http';
import { randomUUID, webcrypto } from 'node:crypto';

const PORT = Number(process.env.FAKE_LOBBY_PORT ?? 4319);
const ORIGIN = `http://localhost:${PORT}`;
const KID = 'e2e-key';
const subtle = webcrypto.subtle;

const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const publicJwk = { ...(await subtle.exportKey('jwk', pair.publicKey)), kid: KID, alg: 'ES256', use: 'sig' };
delete publicJwk.key_ops;
delete publicJwk.ext;

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
const enc = (o) => b64url(Buffer.from(JSON.stringify(o)));

async function sign(sub, name, aud) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: ORIGIN, sub, aud, jti: randomUUID(), name, iat: now, exp: now + 300 };
  const signed = `${enc({ alg: 'ES256', typ: 'JWT', kid: KID })}.${enc(claims)}`;
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, Buffer.from(signed));
  return `${signed}.${b64url(new Uint8Array(sig))}`;
}

const SDK = `const ORIGIN = ${JSON.stringify(ORIGIN)};
const KEY = 'fake-lobby-user';
const read = () => { try { const u = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return u && u.id && u.name ? u : null; } catch { return null; } };
export async function session() { return { user: read() }; }
export async function ticket(gameId) {
  const u = read();
  if (!u) throw new Error('not signed in');
  const q = new URLSearchParams({ sub: u.id, name: u.name, aud: gameId });
  const res = await fetch(ORIGIN + '/ticket?' + q);
  if (!res.ok) throw new Error('ticket failed');
  return res.json();
}
export function loginUrl(returnTo = location.href) { return ORIGIN + '/login?returnTo=' + encodeURIComponent(returnTo); }
export async function logout() { localStorage.removeItem(KEY); return { ok: true }; }
`;

const ID = /^[A-Za-z0-9-]{1,64}$/;

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', ORIGIN);
  res.setHeader('Access-Control-Allow-Origin', '*');
  const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
  if (url.pathname === '/.well-known/jwks.json') return send(200, 'application/json', JSON.stringify({ keys: [publicJwk] }));
  if (url.pathname === '/sdk/yc-game-auth.js') return send(200, 'text/javascript', SDK);
  if (url.pathname === '/ticket') {
    const sub = url.searchParams.get('sub') ?? '';
    const name = (url.searchParams.get('name') ?? '').slice(0, 40);
    if (!ID.test(sub) || !name) return send(400, 'application/json', '{"error":"bad user"}');
    return send(200, 'application/json', JSON.stringify({ ticket: await sign(sub, name, url.searchParams.get('aud') ?? '') }));
  }
  if (url.pathname === '/login') return send(200, 'text/html; charset=utf-8', '<!doctype html><title>fake lobby</title><h1>fake lobby login</h1>');
  if (url.pathname === '/') return send(200, 'text/plain', 'ok');
  return send(404, 'text/plain', 'not found');
}).listen(PORT, () => process.stdout.write(`fake lobby on ${ORIGIN}\n`));
