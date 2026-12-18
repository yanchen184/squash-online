import * as THREE from 'three';

/**
 * 自動鏡頭：比賽鏡頭位置不動，只改視角（FOV）做拉近拉遠。
 * zoom = 1 是原本的比賽鏡頭；> 1 拉近、< 1 拉遠。點擊判定與 screenOf 用同一支鏡頭，所以座標換算跟著縮放。
 */

/** 縮放範圍、強調拉近的幅度、取景縮放速度上限（每秒 log 變化量） */
export interface ZoomTuning {
  readonly min: number;
  readonly max: number;
  readonly punch: number;
  readonly rate: number;
  /** 視線跟著動作平移的比例 */
  readonly pan: number;
}

export interface ZoomOptions {
  readonly enabled: boolean;
  readonly reduced: boolean;
  readonly portrait: boolean;
}

const PHONE: ZoomTuning = { min: 0.84, max: 1.26, punch: 1, rate: 0.45, pan: 1 };
const DESKTOP: ZoomTuning = { min: 0.88, max: 1.14, punch: 0.6, rate: 0.35, pan: 0.6 };
/** 減少動態時縮放範圍收成原本的這個比例、強調拉近乘上 REDUCED_PUNCH */
const REDUCED_RANGE = 0.5;
const REDUCED_PUNCH = 0.35;

export function zoomTuning(o: ZoomOptions): ZoomTuning {
  if (!o.enabled) return { min: 1, max: 1, punch: 0, rate: 0, pan: 0 };
  const base = o.portrait ? PHONE : DESKTOP;
  if (!o.reduced) return base;
  return {
    min: 1 - (1 - base.min) * REDUCED_RANGE,
    max: 1 + (base.max - 1) * REDUCED_RANGE,
    punch: base.punch * REDUCED_PUNCH,
    rate: base.rate * REDUCED_RANGE,
    pan: base.pan * REDUCED_RANGE,
  };
}

export type ZoomKick = 'hit' | 'kill' | 'save' | 'point';

/** 強調拉近：幅度（zoom 乘上 1 + amp）與總長（秒） */
export const KICKS: Readonly<Record<ZoomKick, { amp: number; dur: number }>> = {
  hit: { amp: 0.05, dur: 0.35 },
  save: { amp: 0.1, dur: 0.45 },
  point: { amp: 0.09, dur: 0.6 },
  kill: { amp: 0.16, dur: 0.55 },
};

/** 強調拉近的包絡線：前 25% 拉上去，其餘平順放回，u 在 0..1 之外為 0 */
export function kickEnvelope(u: number): number {
  if (u <= 0 || u >= 1) return 0;
  if (u < 0.25) {
    const k = u / 0.25;
    return k * k * (3 - 2 * k);
  }
  const k = (u - 0.25) / 0.75;
  return 1 - k * k * (3 - 2 * k);
}

/** 取景彈簧的角頻率（rad/s），臨界阻尼 */
const FRAME_OMEGA = 3;
/** 拉遠的速度上限是拉近的這個倍數，球飛高時跟得上 */
const OUT_RATE = 2;

/** 每幀把取景縮放平順地帶向目標，再疊上強調拉近；全部只影響畫面 */
export class ZoomRig {
  /** 取景縮放（log）與它的速度 */
  private logFrame = 0;
  private vel = 0;
  private kickAmp = 0;
  private kickDur = 1;
  private kickT = 1;
  private out = 1;

  get zoom(): number {
    return this.out;
  }

  /** 目前在播的強調拉近種類（給 e2e 讀）；null 表示沒有 */
  kicking: ZoomKick | null = null;

  kick(kind: ZoomKick): void {
    const k = KICKS[kind];
    const now = this.kickAmp * kickEnvelope(this.kickT / this.kickDur);
    if (now >= k.amp) return;
    this.kickAmp = k.amp;
    this.kickDur = k.dur;
    this.kickT = 0;
    this.kicking = kind;
  }

  reset(): void {
    this.logFrame = 0;
    this.vel = 0;
    this.kickT = this.kickDur;
    this.kicking = null;
    this.out = 1;
  }

  /**
   * frame：取景需要的縮放（點都在舒適邊界內）；tight：所有點剛好不出畫面的最大縮放。
   * 回傳這一幀要用的 zoom。
   */
  update(dt: number, frame: number, tight: number, t: ZoomTuning): number {
    const step = Math.max(0, Math.min(0.1, dt));
    const goal = Math.log(clamp(frame, t.min, t.max));
    const accel = FRAME_OMEGA * FRAME_OMEGA * (goal - this.logFrame) - 2 * FRAME_OMEGA * this.vel;
    this.vel = clamp(this.vel + accel * step, -t.rate * OUT_RATE, t.rate);
    this.logFrame = clamp(this.logFrame + this.vel * step, Math.log(t.min), Math.log(t.max));
    this.kickT = Math.min(this.kickDur, this.kickT + step);
    const env = this.kickAmp * t.punch * kickEnvelope(this.kickT / this.kickDur);
    if (this.kickT >= this.kickDur) this.kicking = null;
    const base = Math.exp(this.logFrame);
    const cap = Math.max(t.min, Math.min(t.max * (1 + t.punch * KICKS.kill.amp), tight));
    this.out = Math.min(base * (1 + env), Math.max(base, cap));
    return this.out;
  }
}

/** 取景要看到的點；m 是離畫面邊緣的舒適距離（NDC） */
export interface FramePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly m: number;
}

/** 畫面可用範圍（NDC）：底部被觸控列擋住時 bottom > -1 */
export interface FrameBox {
  readonly bottom: number;
}

const scratch = new THREE.PerspectiveCamera();
const v = new THREE.Vector3();

export function fovFor(baseFov: number, zoom: number): number {
  const half = THREE.MathUtils.degToRad(baseFov / 2);
  return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) / zoom));
}

function fits(cam: THREE.PerspectiveCamera, points: readonly FramePoint[], box: FrameBox, marginScale: number): boolean {
  for (const p of points) {
    v.set(p.x, p.y, p.z).project(cam);
    if (v.z > 1) return false;
    const m = p.m * marginScale;
    if (v.x < -1 + m || v.x > 1 - m || v.y > 1 - m || v.y < box.bottom + m) return false;
  }
  return true;
}

/**
 * 在 [lo, hi] 內找所有點都看得到的最大縮放（二分搜尋）；marginScale 乘在每點的舒適距離上。
 * camera 只讀它的位置、朝向與 view offset。lo 也放不下時回傳 lo。
 */
export function fitZoom(camera: THREE.PerspectiveCamera, baseFov: number, points: readonly FramePoint[], box: FrameBox, lo: number, hi: number, marginScale = 1): number {
  scratch.copy(camera);
  const test = (z: number): boolean => {
    scratch.fov = fovFor(baseFov, z);
    scratch.updateProjectionMatrix();
    return fits(scratch, points, box, marginScale);
  };
  if (test(hi)) return hi;
  if (!test(lo)) return lo;
  let a = lo;
  let b = hi;
  for (let i = 0; i < 10; i++) {
    const mid = (a + b) / 2;
    if (test(mid)) a = mid;
    else b = mid;
  }
  return a;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, x));
}

export interface FrameScene {
  readonly me: { readonly x: number; readonly z: number };
  readonly them: { readonly x: number; readonly z: number } | null;
  /** 球的位置；不在場上時 null */
  readonly ball: { readonly x: number; readonly y: number; readonly z: number } | null;
  readonly courtW: number;
  readonly courtL: number;
  readonly frontOut: number;
}

const HEAD = 1.9;
/** 自己附近要留著能點的地板範圍（m）：左右、往前、往後 */
const TAP_SIDE = 1.2;
const TAP_AHEAD = 1.6;
const TAP_BEHIND = 1;

/** 取景要看到的點：整面前牆、兩位球員、球與影子、自己附近能點的地板 */
export function framePoints(s: FrameScene): FramePoint[] {
  const pts: FramePoint[] = [
    { x: 0, y: 0, z: 0, m: 0.02 },
    { x: s.courtW, y: 0, z: 0, m: 0.02 },
    { x: 0, y: s.frontOut, z: 0, m: 0.02 },
    { x: s.courtW, y: s.frontOut, z: 0, m: 0.02 },
  ];
  const body = (p: { x: number; z: number }): void => {
    pts.push({ x: p.x, y: 0, z: p.z, m: 0.12 }, { x: p.x, y: HEAD, z: p.z, m: 0.06 });
  };
  body(s.me);
  if (s.them) body(s.them);
  const cx = (x: number): number => clamp(x, 0, s.courtW);
  const cz = (z: number): number => clamp(z, 0, s.courtL);
  for (const dx of [-TAP_SIDE, TAP_SIDE]) {
    pts.push({ x: cx(s.me.x + dx), y: 0, z: cz(s.me.z - TAP_AHEAD), m: 0.03 }, { x: cx(s.me.x + dx), y: 0, z: cz(s.me.z + TAP_BEHIND), m: 0.03 });
  }
  if (s.ball) pts.push({ x: s.ball.x, y: s.ball.y, z: s.ball.z, m: 0.1 }, { x: s.ball.x, y: 0, z: s.ball.z, m: 0.05 });
  return pts;
}

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** 視線往場上動作的深度與高度偏移上限（m） */
const AIM_BACK = 2.2;
const AIM_FRONT = 0.6;
const AIM_UP = 1.1;
/** 動作重心離這個深度（m）時視線不偏 */
const AIM_REST_Z = 5.2;

/** 視線偏移（m）：比賽鏡頭的看點往球員與球的重心偏一點，球飛高時往上抬；乘上 tuning.pan 再加到看點 */
export function aimOffset(s: FrameScene): { dy: number; dz: number } {
  const zs = [s.me.z, ...(s.them ? [s.them.z] : []), ...(s.ball ? [s.ball.z] : [])];
  const mean = zs.reduce((a, b) => a + b, 0) / zs.length;
  const dz = clamp((mean - AIM_REST_Z) * 0.6, -AIM_FRONT, AIM_BACK);
  const dy = s.ball ? clamp((s.ball.y - 2) * 0.35, 0, AIM_UP) : 0;
  return { dy, dz };
}

/** 前場拉到最近的深度、退到這個深度（m）回到 1 倍 */
const NEAR_Z = 5;
const FAR_Z = 9;
/** 球高過 LOB_FROM（m）開始拉遠，到 LOB_FULL 拉到最遠 */
const LOB_FROM = 2.4;
const LOB_FULL = 5;

/**
 * 構圖想要的縮放：球員與球都在前場時拉到 max；最後面的人退到後場回到 1；球飛高時往 min 拉遠。
 * 實際縮放還要再被「所有點看得到」的 fitZoom 夾住。
 */
export function desiredZoom(s: FrameScene, t: ZoomTuning): number {
  const low = s.ball && s.ball.y < LOB_FROM ? [s.ball.z] : [];
  const rear = Math.max(s.me.z, ...(s.them ? [s.them.z] : []), ...low);
  const depth = smooth((rear - NEAR_Z) / (FAR_Z - NEAR_Z));
  const near = t.max + (1 - t.max) * depth;
  const lob = s.ball ? smooth((s.ball.y - LOB_FROM) / (LOB_FULL - LOB_FROM)) : 0;
  return near + (t.min - near) * lob;
}

function smooth(u: number): number {
  const k = clamp(u, 0, 1);
  return k * k * (3 - 2 * k);
}
