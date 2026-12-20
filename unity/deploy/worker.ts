import { isRoomCode, randomRoomCode } from '../../src/net/protocol';
import type { GuestRoomDO } from './guest-room-do';

export { GuestRoomDO } from './guest-room-do';

interface Env {
  readonly ASSETS: Fetcher;
  readonly ROOMS: DurableObjectNamespace<GuestRoomDO>;
}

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

async function createRoom(env: Env): Promise<Response> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomRoomCode();
    if (await env.ROOMS.get(env.ROOMS.idFromName(code)).init(code)) return json(201, { code });
  }
  return json(503, { error: '暫時建不了房間，請再試一次' });
}

function handleApi(request: Request, env: Env, url: URL): Promise<Response> | Response {
  if (url.pathname === '/api/rooms' && request.method === 'POST') return createRoom(env);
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
