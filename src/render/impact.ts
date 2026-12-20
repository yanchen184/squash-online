import type { Side, SimEvent } from '../sim/types';
import { type StrokeKind } from './motion';

type HitEvent = Extract<SimEvent, { type: 'hit' }>;

/** 一次撞擊的畫面回饋：停格（幀，60fps）與鏡頭震動（幅度 m、時長 ms） */
export interface Impact {
  stopFrames: number;
  shake: number;
  shakeMs: number;
}

export const NO_IMPACT: Impact = { stopFrames: 0, shake: 0, shakeMs: 0 };

/** 停格上限：殺球完美時機 7 幀 ≈ 117 ms */
export const MAX_STOP_FRAMES = 7;

/**
 * 每種揮拍的基準回饋，依出手力道排序：殺球、高壓最重；抽球中等；側牆球再輕；截擊、高球只頓 1 幀；短球不停。
 * 震動幅度是鏡頭位移（m），鏡頭離球場約 10 m，0.08 m 約 0.5°，落點圈仍看得清楚。
 */
export const IMPACTS: Record<StrokeKind, Impact> = {
  kill: { stopFrames: 6, shake: 0.08, shakeMs: 180 },
  overhead: { stopFrames: 5, shake: 0.07, shakeMs: 170 },
  drive: { stopFrames: 3, shake: 0.035, shakeMs: 140 },
  boast: { stopFrames: 2, shake: 0.025, shakeMs: 120 },
  rboast: { stopFrames: 2, shake: 0.025, shakeMs: 120 },
  volley: { stopFrames: 1, shake: 0, shakeMs: 0 },
  lob: { stopFrames: 1, shake: 0, shakeMs: 0 },
  drop: { stopFrames: 0, shake: 0, shakeMs: 0 },
};

/** 對手擊球的震動比例：自己打的球震得比較明顯 */
const OPPONENT_SHAKE = 0.6;
/** 前牆撞擊速度（m/s）達到這個值才震 */
export const FRONT_HARD_SPEED = 16;
export const FRONT_IMPACT: Impact = { stopFrames: 0, shake: 0.02, shakeMs: 110 };
/** 擦邊（nick）與打到 tin */
export const NICK_IMPACT: Impact = { stopFrames: 0, shake: 0.04, shakeMs: 150 };
export const TIN_IMPACT: Impact = { stopFrames: 0, shake: 0.04, shakeMs: 150 };

/** 擊球的回饋：完美時機 +1 幀、失準 -2 幀且震動減半、撲救 -1 幀；減少動態時停格減半、不震動 */
export function hitImpact(e: HitEvent, stroke: StrokeKind, me: Side, reduced: boolean): Impact {
  if (e.shot === 'serve') return NO_IMPACT;
  const base = IMPACTS[stroke];
  const bonus = e.quality === 'perfect' ? 1 : e.quality === 'loose' ? -2 : 0;
  const reach = e.reach === 'dive' ? -1 : 0;
  const frames = base.stopFrames === 0 ? 0 : Math.max(0, Math.min(MAX_STOP_FRAMES, base.stopFrames + bonus + reach));
  const scale = (e.quality === 'loose' ? 0.5 : 1) * (e.side === me ? 1 : OPPONENT_SHAKE);
  return withReduced({ stopFrames: frames, shake: base.shake * scale, shakeMs: base.shakeMs }, reduced);
}

/** 球大力撞前牆的回饋 */
export function wallImpact(speed: number, reduced: boolean): Impact {
  return speed >= FRONT_HARD_SPEED ? withReduced(FRONT_IMPACT, reduced) : NO_IMPACT;
}

export function withReduced(impact: Impact, reduced: boolean): Impact {
  if (!reduced) return impact;
  return { stopFrames: Math.floor(impact.stopFrames / 2), shake: 0, shakeMs: 0 };
}

/** 鏡頭震動：二次方衰減，時長到了位移歸零；同時有多個震動時取當下較強的那個 */
export class ShakeRig {
  private amp = 0;
  private duration = 0;
  private t = 0;
  reduceMotion = false;

  kick(amp: number, ms: number): void {
    if (this.reduceMotion || amp <= 0 || ms <= 0) return;
    if (amp < this.current) return;
    this.amp = amp;
    this.duration = ms / 1000;
    this.t = 0;
  }

  /** 目前的震動幅度（m） */
  get current(): number {
    if (this.duration === 0 || this.t >= this.duration) return 0;
    const k = 1 - this.t / this.duration;
    return this.amp * k * k;
  }

  get active(): boolean {
    return this.current > 0;
  }

  /** 推進 dt 秒，回傳鏡頭在自己右方、上方的位移（m） */
  update(dt: number): { x: number; y: number } {
    if (this.reduceMotion) {
      this.duration = 0;
      return { x: 0, y: 0 };
    }
    this.t += dt;
    const a = this.current;
    if (a === 0) return { x: 0, y: 0 };
    return { x: Math.sin(this.t * 2 * Math.PI * 26) * a, y: Math.cos(this.t * 2 * Math.PI * 19) * a * 0.6 };
  }
}
