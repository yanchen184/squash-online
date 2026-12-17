import { isRoomCode, randomRoomCode } from '../src/net/protocol';
import { redeemTicket } from './auth';
import { speedOf, type Env } from './env';
import { GAME_ID, TicketError } from './ticket';

export { RoomDO } from './room-do';
export { TicketLedger } from './ledger';

const MAX_BODY_BYTES = 8192;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function readTicket(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new TicketError('請求太大');
  try {
    return (JSON.parse(text) as { ticket?: unknown }).ticket;
  } catch {
    throw new TicketError('請求格式錯誤');
  }
}

async function createRoom(request: Request, env: Env): Promise<Response> {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return json(415, { error: '請用 JSON' });
  try {
    await redeemTicket(env, await readTicket(request));
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = randomRoomCode();
      if (await env.ROOMS.get(env.ROOMS.idFromName(code)).init(code)) return json(201, { code });
    }
    return json(503, { error: '暫時建不了房間，請再試一次' });
  } catch (error) {
    if (error instanceof TicketError) return json(401, { error: error.message });
    throw error;
  }
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  if (url.pathname === '/api/config' && request.method === 'GET') {
    return json(200, { lobbyOrigin: env.LOBBY_ORIGIN, gameId: GAME_ID, speed: speedOf(env) });
  }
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
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, url);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
