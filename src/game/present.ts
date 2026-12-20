import type { MatchState, SimEvent } from '../sim/types';
import { TICK_MS, type Frame } from './session';

/** 停格結束後追趕的額外速度：畫面以 1 + CATCHUP 倍速播，直到追上模擬 */
export const CATCHUP = 0.5;
/** 保留的 tick 狀態數，要涵蓋最長停格加追趕的落後量 */
const HISTORY = 48;

/** 交給場景畫的一幀；frozen 時角色動畫、球、特效都停在原地 */
export interface Shown {
  readonly prev: MatchState;
  readonly curr: MatchState;
  readonly alpha: number;
  readonly events: readonly SimEvent[];
  readonly frozen: boolean;
}

/**
 * 擊球停格只作用在畫面：模擬照牆鐘時間走（單機與線上都一樣，結果不受影響），
 * 畫面停在擊球那一刻，停完再稍快播放追上，球與角色不會跳格。事件跟著畫面時間交出去。
 */
export class Presenter {
  private readonly states = new Map<number, MatchState>();
  /** 畫面時間，單位 tick：畫 lerp(states[floor], states[floor + 1], 小數) */
  private at: number | null = null;
  private delivered = -1;
  private holdMs = 0;
  private lagTicks = 0;

  /** 畫面停住 ms 毫秒；重複呼叫時取較長的那個 */
  hold(ms: number): void {
    this.holdMs = Math.max(this.holdMs, ms);
  }

  get holding(): boolean {
    return this.holdMs > 0;
  }

  /** 畫面落後模擬多少 tick */
  get lag(): number {
    return this.lagTicks;
  }

  reset(): void {
    this.states.clear();
    this.at = null;
    this.delivered = -1;
    this.holdMs = 0;
    this.lagTicks = 0;
  }

  advance(f: Frame, wallMs: number): Shown {
    for (const s of f.ticks ?? []) this.states.set(s.tick, s);
    this.states.set(f.curr.tick, f.curr);
    this.states.set(f.prev.tick, f.prev);
    for (const t of this.states.keys()) if (t < f.curr.tick - HISTORY || t > f.curr.tick) this.states.delete(t);

    const live = f.curr.tick - 1 + f.alpha;
    const frozen = this.holdMs > 0;
    if (frozen) this.holdMs = Math.max(0, this.holdMs - wallMs);
    let at = this.at ?? live;
    if (!frozen && at < live) at = Math.min(live, at + (wallMs / TICK_MS) * (1 + CATCHUP));
    if (at > live || !this.covers(at)) return this.snap(f, live, frozen);
    this.at = at;
    this.lagTicks = live - at;
    if (this.lagTicks === 0) return { prev: f.prev, curr: f.curr, alpha: f.alpha, events: this.release(Math.floor(at) + 1, f), frozen };
    const k = Math.floor(at);
    return { prev: this.states.get(k)!, curr: this.states.get(k + 1)!, alpha: at - k, events: this.release(k + 1, f), frozen };
  }

  private covers(at: number): boolean {
    const k = Math.floor(at);
    return this.states.has(k) && this.states.has(k + 1);
  }

  /** 沒有可內插的歷史（開局、教學擺位、時間倒退）：直接畫模擬當下 */
  private snap(f: Frame, live: number, frozen: boolean): Shown {
    const fresh = this.at === null || this.delivered < 0;
    this.at = live;
    this.lagTicks = 0;
    const events = fresh || f.curr.tick < this.delivered ? f.events : this.release(f.curr.tick, f);
    this.delivered = f.curr.tick;
    return { prev: f.prev, curr: f.curr, alpha: f.alpha, events, frozen };
  }

  /** 交出 tick 編號到 upTo 為止、還沒交過的事件 */
  private release(upTo: number, f: Frame): readonly SimEvent[] {
    if (this.delivered < 0) {
      this.delivered = upTo;
      return f.events;
    }
    const out: SimEvent[] = [];
    for (let t = this.delivered + 1; t <= upTo; t++) {
      const s = this.states.get(t);
      if (s) out.push(...s.events);
    }
    this.delivered = Math.max(this.delivered, upTo);
    return out;
  }
}
