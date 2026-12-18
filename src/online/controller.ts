import { characterOf, type CharacterId } from '../game/characters';
import type { WeatherId } from '../game/weather';
import { CharacterPicker } from '../ui/characterPicker';
import { isRoomCode, RECONNECT_GRACE_MS, type SeatInfo, type ServerMessage } from '../net/protocol';
import { aiInput, createAi, HUMAN_PROXY, viewFor, type AiMemory } from '../sim/ai';
import { TICK_RATE } from '../sim/constants';
import type { Side } from '../sim/types';
import { RoomClient } from './client';
import { Lobby, type LobbyUser } from './lobby';
import { OnlineSession } from './session';

const $ = <T extends HTMLElement>(sel: string): T => {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`missing element ${sel}`);
  return el;
};

export type OnlineSheet = 'online' | 'room';

/** What the controller needs from the page that owns the court and the menus. */
export interface OnlineHost {
  show(sheet: OnlineSheet | null): void;
  /** The match started (or resumed after a reconnect): render `session` from now on; `introSeconds` > 0 shows the versus card first. */
  play(session: OnlineSession, weather: WeatherId, characters: [CharacterId, CharacterId], introSeconds: number): void;
  /** 玩家上次選的角色，進房後預設送出 */
  character(): CharacterId;
  /** 玩家在房內換了角色，存回設定 */
  pickCharacter(character: CharacterId): void;
  /** 建房時決定的天氣，會傳給房內兩位玩家 */
  roomWeather(): WeatherId;
  /** The server ended the match. */
  result(won: boolean, reason: 'score' | 'forfeit', games: [number, number]): void;
  /** Leave online play and return to the main menu. */
  menu(): void;
}

/** Public state used by the HUD and by automated tests (`window.__wallrally.online()`). */
export interface OnlineInfo {
  readonly code: string | null;
  readonly seat: Side | null;
  readonly phase: 'lobby' | 'playing' | 'result' | null;
  readonly status: 'idle' | 'open' | 'retrying' | 'closed';
  readonly rtt: number;
  readonly names: [string, string];
  readonly characters: [CharacterId | null, CharacterId | null];
  readonly result: { winner: Side; reason: 'score' | 'forfeit' } | null;
}

/** Online 1v1: lobby login, create or join a room, ready up, play on the authoritative server. */
export class OnlineController {
  private lobby: Lobby | null = null;
  private user: LobbyUser | null = null;
  private client: RoomClient | null = null;
  private session: OnlineSession | null = null;
  private pilot: AiMemory | null = null;
  private seat: Side | null = null;
  private code: string | null = null;
  private phase: OnlineInfo['phase'] = null;
  private status: OnlineInfo['status'] = 'idle';
  private seats: [SeatInfo | null, SeatInfo | null] = [null, null];
  private lastResult: OnlineInfo['result'] = null;
  private peerAwayUntil = 0;
  private readonly picker: CharacterPicker;

  constructor(private readonly host: OnlineHost, private readonly autopilot: boolean) {
    this.picker = new CharacterPicker($('#room-cards'), host.character(), (character) => {
      this.host.pickCharacter(character);
      this.client?.send({ t: 'pick', character });
    }, 'room-pick');
    $('#create-room').addEventListener('click', () => void this.create());
    $<HTMLFormElement>('#join-form').addEventListener('submit', (e) => {
      e.preventDefault();
      void this.join($<HTMLInputElement>('#join-code').value);
    });
    $<HTMLInputElement>('#join-code').addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    });
    $('#ready').addEventListener('click', () => {
      const mine = this.seat === null ? null : this.seats[this.seat];
      this.client?.send({ t: 'ready', ready: !mine?.ready });
    });
    $('#leave-room').addEventListener('click', () => this.host.menu());
  }

  get active(): boolean {
    return this.client !== null;
  }

  info(): OnlineInfo {
    const names: [string, string] = [this.seats[0]?.name ?? '', this.seats[1]?.name ?? ''];
    const characters: OnlineInfo['characters'] = [this.seats[0]?.character ?? null, this.seats[1]?.character ?? null];
    return { code: this.code, seat: this.seat, phase: this.phase, status: this.status, rtt: this.client?.rtt ?? -1, names, characters, result: this.lastResult };
  }

  /** Opens the online sheet; joins `room` right away when given and signed in. */
  async open(room: string | null = null): Promise<void> {
    this.host.show('online');
    this.setError(null);
    $('#online-status').textContent = '連線大廳中…';
    $('#login').hidden = true;
    $('#online-actions').hidden = true;
    try {
      this.lobby ??= await Lobby.connect();
      this.user = await this.lobby.user();
    } catch (e) {
      $('#online-status').textContent = '暫時連不上大廳';
      this.setError(e instanceof Error ? e.message : '連不上大廳');
      return;
    }
    if (!this.user) {
      $('#online-status').textContent = '線上對戰需要大廳帳號，單機對 AI 不用登入';
      const back = new URL(location.href);
      back.search = room ? `?room=${room}` : '?online=1';
      const login = $<HTMLAnchorElement>('#login');
      login.href = this.lobby.loginUrl(back.href);
      login.hidden = false;
      return;
    }
    $('#online-status').textContent = `已登入：${this.user.name}`;
    $('#online-actions').hidden = false;
    if (room) await this.join(room);
  }

  private setError(text: string | null): void {
    const el = $('#online-error');
    el.textContent = text ?? '';
    el.hidden = text === null;
  }

  private async create(): Promise<void> {
    if (!this.lobby || !this.user) return;
    const button = $<HTMLButtonElement>('#create-room');
    button.disabled = true;
    this.setError(null);
    try {
      this.connect(await this.lobby.createRoom(this.host.roomWeather()));
    } catch (e) {
      this.setError(e instanceof Error ? e.message : '建立房間失敗');
    } finally {
      button.disabled = false;
    }
  }

  private async join(raw: string): Promise<void> {
    const code = raw.trim().toUpperCase();
    if (!isRoomCode(code)) {
      this.setError('房號是 4 碼英數字');
      return;
    }
    if (!this.lobby || !this.user) return;
    this.connect(code);
  }

  private connect(code: string): void {
    this.leave();
    this.code = code;
    this.phase = 'lobby';
    history.replaceState(null, '', `?room=${code}`);
    $('#room-code').textContent = code;
    this.renderSeats();
    this.host.show('room');
    const client = new RoomClient(this.lobby!, code, {
      message: (m) => this.onMessage(m),
      status: (s) => {
        this.status = s;
        this.renderBanner();
      },
      fatal: (reason) => {
        this.status = 'closed';
        this.client = null;
        this.session = null;
        if (this.phase === 'result') return;
        this.host.menu();
        void this.open().then(() => this.setError(reason));
      },
    });
    this.client = client;
    void client.connect();
  }

  private onMessage(m: ServerMessage): void {
    switch (m.t) {
      case 'welcome':
        this.seat = m.seat;
        this.session?.reset();
        this.picker.value = this.host.character();
        this.client?.send({ t: 'pick', character: this.picker.value });
        return;
      case 'lobby':
        this.seats = m.seats;
        this.phase = m.phase;
        this.renderSeats();
        if (m.phase === 'lobby') {
          this.session = null;
          this.lastResult = null;
          this.host.show('room');
        }
        return;
      case 'start':
        if (this.seat === null || !this.client) return;
        if (!this.session) {
          this.session = new OnlineSession(this.seat, m.speed, this.client);
          this.pilot = this.autopilot ? createAi((Date.now() ^ this.seat) >>> 0, HUMAN_PROXY) : null;
          this.lastResult = null;
        }
        this.phase = 'playing';
        this.host.play(this.session, m.weather, m.characters, m.intro / TICK_RATE);
        return;
      case 'state':
        if (this.seat === null || !this.session) return;
        this.session.snapshot(m.state, m.ack[this.seat], m.last[this.seat === 0 ? 1 : 0], m.paused);
        return;
      case 'peer':
        if (m.seat === this.seat) return;
        this.peerAwayUntil = m.connected ? 0 : Date.now() + m.graceMs;
        this.renderBanner();
        return;
      case 'result': {
        if (this.seat === null) return;
        this.lastResult = { winner: m.winner, reason: m.reason };
        this.phase = 'result';
        this.peerAwayUntil = 0;
        this.renderBanner();
        const games = this.session?.state?.score.games ?? [0, 0];
        const mine = this.seat === 0 ? games : ([games[1], games[0]] as [number, number]);
        this.host.result(m.winner === this.seat, m.reason, [mine[0], mine[1]]);
        return;
      }
      case 'error':
      case 'pong':
        return;
    }
  }

  /** Local input for one tick: the keyboard, or the human-proxy AI in automated tests. */
  read(keys: () => number): number {
    const s = this.session?.state;
    if (this.pilot && s && this.seat !== null) return aiInput(viewFor(s, this.seat), this.seat, this.pilot);
    return keys();
  }

  requestRematch(): void {
    this.client?.send({ t: 'rematch' });
  }

  /** Opponent name for the HUD. */
  opponentName(): string {
    if (this.seat === null) return '對手';
    return this.seats[this.seat === 0 ? 1 : 0]?.name ?? '對手';
  }

  /** Refreshes the latency text and the disconnect banner; called every frame while playing. */
  tick(): void {
    const ping = $('#ping');
    const rtt = this.client?.rtt ?? -1;
    ping.textContent = rtt < 0 ? '延遲 —' : `延遲 ${Math.round(rtt)} ms`;
    ping.dataset.level = rtt < 0 ? 'none' : rtt < 80 ? 'good' : rtt < 160 ? 'ok' : 'bad';
    if (this.peerAwayUntil > 0) this.renderBanner();
  }

  private renderBanner(): void {
    const banner = $('#net-banner');
    let text = '';
    if (this.client && this.status === 'retrying') text = `連線中斷，重新連線中…（${RECONNECT_GRACE_MS / 1000} 秒內回來可繼續）`;
    else if (this.peerAwayUntil > 0) {
      const left = Math.max(0, Math.ceil((this.peerAwayUntil - Date.now()) / 1000));
      text = `對手斷線，比賽暫停．${left} 秒內沒回來判對手棄權`;
    }
    banner.textContent = text;
    banner.hidden = text === '';
  }

  private renderSeats(): void {
    for (const side of [0, 1] as const) {
      const li = $(`[data-testid="seat-${side}"]`);
      const s = this.seats[side];
      const you = side === this.seat ? '（你）' : '';
      li.replaceChildren();
      if (s) {
        const who = document.createElement('span');
        const character = characterOf(s.character);
        who.className = 'who';
        who.style.setProperty('--accent', character.color);
        who.textContent = character.name;
        li.append(`${s.name}${you}　`, who, `　${!s.connected ? '斷線中' : s.ready ? '已準備' : '未準備'}`);
      } else li.textContent = '等待對手加入…';
      li.dataset.ready = String(Boolean(s?.ready));
      li.dataset.character = s?.character ?? '';
    }
    const mine = this.seat === null ? null : this.seats[this.seat];
    this.picker.disabled = !mine || mine.ready;
    $('#ready').textContent = mine?.ready ? '取消準備' : '準備';
    $<HTMLButtonElement>('#ready').disabled = this.seat === null;
  }

  /** Closes the room connection (going back to the menu). */
  leave(): void {
    this.client?.close();
    this.client = null;
    this.session = null;
    this.seat = null;
    this.code = null;
    this.phase = null;
    this.status = 'idle';
    this.seats = [null, null];
    this.peerAwayUntil = 0;
    $('#net-banner').hidden = true;
    if (new URLSearchParams(location.search).has('room')) history.replaceState(null, '', location.pathname);
  }

  /** Test hook: drops the socket like a network failure. */
  drop(): void {
    this.client?.dropForTest();
  }
}
