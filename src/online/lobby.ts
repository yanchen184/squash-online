import type { WeatherId } from '../game/weather';
/** Login through the game.yanchen.app lobby SDK. The SDK is loaded from the lobby origin the Worker reports. */

export interface OnlineConfig {
  readonly lobbyOrigin: string;
  readonly gameId: string;
  readonly speed: number;
}

export interface LobbyUser {
  readonly id: string;
  readonly name: string;
}

interface LobbySdk {
  session(): Promise<{ user: { id: string; name: string } | null }>;
  ticket(gameId: string): Promise<{ ticket: string }>;
  loginUrl(returnTo?: string): string;
  logout(): Promise<unknown>;
}

const isConfig = (x: unknown): x is OnlineConfig => {
  if (typeof x !== 'object' || x === null) return false;
  const c = x as Record<string, unknown>;
  return typeof c.lobbyOrigin === 'string' && typeof c.gameId === 'string' && typeof c.speed === 'number';
};

export class Lobby {
  private constructor(
    readonly config: OnlineConfig,
    private readonly sdk: LobbySdk,
  ) {}

  static async connect(): Promise<Lobby> {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (!res.ok) throw new Error('連不上遊戲伺服器');
    const config: unknown = await res.json();
    if (!isConfig(config)) throw new Error('伺服器設定格式錯誤');
    const origin = new URL(config.lobbyOrigin).origin;
    const sdk = (await import(/* @vite-ignore */ `${origin}/sdk/yc-game-auth.js`)) as LobbySdk;
    return new Lobby(config, sdk);
  }

  async user(): Promise<LobbyUser | null> {
    const { user } = await this.sdk.session();
    return user ? { id: user.id, name: user.name } : null;
  }

  async ticket(): Promise<string> {
    const { ticket } = await this.sdk.ticket(this.config.gameId);
    if (typeof ticket !== 'string' || ticket.length === 0) throw new Error('取不到登入票證');
    return ticket;
  }

  loginUrl(returnTo: string): string {
    return this.sdk.loginUrl(returnTo);
  }

  async logout(): Promise<void> {
    await this.sdk.logout();
  }

  /** Creates a room on the server; returns its code. */
  async createRoom(weather: WeatherId): Promise<string> {
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket: await this.ticket(), weather }),
    });
    const body = (await res.json().catch(() => ({}))) as { code?: unknown; error?: unknown };
    if (!res.ok || typeof body.code !== 'string') throw new Error(typeof body.error === 'string' ? body.error : '建立房間失敗');
    return body.code;
  }
}
