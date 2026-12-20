import { isRoomCode, randomRoomCode } from '../../src/net/protocol';
import { redeemTicket } from '../../worker/auth';
import { TicketError } from '../../worker/ticket';
import { UNITY_GAME_ID, type Env } from './env';

export { RoomDO } from './room-do';
export { TicketLedger } from '../../worker/ledger';

const MAX_BODY_BYTES = 4096;

const ENCODINGS = [
  { suffix: '.br', encoding: 'br' },
  { suffix: '.gz', encoding: 'gzip' },
] as const;

const CONTENT_TYPES = [
  { suffix: '.wasm', type: 'application/wasm' },
  { suffix: '.js', type: 'application/javascript; charset=utf-8' },
  { suffix: '.json', type: 'application/json; charset=utf-8' },
  { suffix: '.data', type: 'application/octet-stream' },
] as const;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

function precompressed(pathname: string): { encoding: string; type: string } | null {
  const match = ENCODINGS.find((e) => pathname.endsWith(e.suffix));
  if (!match) return null;
  const inner = pathname.slice(0, -match.suffix.length);
  const type = CONTENT_TYPES.find((t) => inner.endsWith(t.suffix));
  return { encoding: match.encoding, type: type ? type.type : 'application/octet-stream' };
}

async function serveAsset(request: Request, env: Env): Promise<Response> {
  const response = await env.ASSETS.fetch(request);
  const info = precompressed(new URL(request.url).pathname);
  if (!info || !response.ok) return response;
  const headers = new Headers(response.headers);
  headers.set('Content-Encoding', info.encoding);
  headers.set('Content-Type', info.type);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  headers.append('Vary', 'Accept-Encoding');
  // The body is already compressed; "manual" stops the runtime from compressing it again.
  return new Response(response.body, { status: response.status, headers, encodeBody: 'manual' });
}

async function readTicket(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new TicketError('請求太大');
  try {
    return (JSON.parse(text) as { ticket?: unknown }).ticket;
  } catch {
    throw new TicketError('請求格式錯誤');
  }
}

/** Creating a room needs a lobby ticket issued for this game. */
async function createRoom(request: Request, env: Env): Promise<Response> {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return json(415, { error: '請用 JSON' });
  try {
    await redeemTicket(env, await readTicket(request), UNITY_GAME_ID);
  } catch (error) {
    if (error instanceof TicketError) return json(401, { error: error.message });
    throw error;
  }
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomRoomCode();
    if (await env.ROOMS.get(env.ROOMS.idFromName(code)).init(code)) return json(201, { code });
  }
  return json(503, { error: '暫時建不了房間，請再試一次' });
}

function handleApi(request: Request, env: Env, url: URL): Promise<Response> | Response {
  if (url.pathname === '/api/config' && request.method === 'GET') return json(200, { lobbyOrigin: env.LOBBY_ORIGIN, gameId: UNITY_GAME_ID });
  if (url.pathname === '/api/rooms' && request.method === 'POST') return createRoom(request, env);
  const ws = /^\/api\/rooms\/([^/]+)\/ws$/.exec(url.pathname);
  if (ws && request.method === 'GET') {
    const code = (ws[1] ?? '').toUpperCase();
    if (!isRoomCode(code)) return json(404, { error: '找不到這個房間' });
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json(426, { error: '需要 WebSocket' });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  }
  return json(404, { error: '找不到這個 API' });
}

export default {
  fetch(request, env): Promise<Response> | Response {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, url);
    return serveAsset(request, env);
  },
} satisfies ExportedHandler<Env>;
