import { DIVE_RECOVER_TICKS, LUNGE_RECOVER_TICKS, SPLIT_TICKS, STAMINA_LOW, SWING_SWEET, SWING_TICKS } from '../sim/constants';
import type { Player, Quality, Reach, ShotKeyName, SimEvent } from '../sim/types';
import { type MotionStyle, STYLE_SCALES } from '../game/characters';

/** 揮拍型態：六個球路鍵，加上截擊與高壓兩種擊球情境（由 hit 事件的 volley / overhead 決定） */
export type StrokeKind = ShotKeyName | 'volley' | 'overhead';

/**
 * 一種揮拍的手感。windup / recovery 取自 PixelFX act 的 actTiming（秒），freeze 取第一個 hit 的 stop（球拍只碰球一次），
 * 其餘是把它換算成 sprite 變形的幅度；hitstop 是 freeze × 30 取整後夾在 2～6 幀。
 */
export interface StrokeProfile {
  /** 參考的 PixelFX act 模組 */
  act: string;
  windup: number;
  freeze: number;
  recovery: number;
  /** 擊球停格幀數（60fps），2～6 */
  hitstop: number;
  /** 引拍幅度 0～1：身體後拉與壓低的比例 */
  coil: number;
  /** 出手曲線指數：>1 慢拉快甩（重擊），<1 一路推出去（輕推） */
  release: number;
  /** 收拍長度（tick），從 hit 事件起算 */
  follow: number;
  /** 收拍時往上撈的高度（m） */
  lift: number;
  /** 轉身幅度 0～1：sprite 橫向壓縮模擬側身 */
  turn: number;
  /** 收拍前傾角（rad） */
  lean: number;
  /** 重擊：收拍有殘影、鏡頭微震 */
  heavy: boolean;
}

function hitstopOf(freeze: number): number {
  return Math.max(2, Math.min(6, Math.round(freeze * 30)));
}

function profile(p: Omit<StrokeProfile, 'hitstop'>): StrokeProfile {
  return { ...p, hitstop: hitstopOf(p.freeze) };
}

export const STROKES: Record<StrokeKind, StrokeProfile> = {
  kill: profile({ act: 'melee/heavy-cleave', windup: 0.42, freeze: 0.2, recovery: 0, coil: 1, release: 1.9, follow: 18, lift: 0, turn: 0.25, lean: 0.32, heavy: true }),
  drive: profile({ act: 'melee/sword-slash', windup: 0.55, freeze: 0.14, recovery: 0.11, coil: 0.7, release: 1.4, follow: 12, lift: 0.02, turn: 0.2, lean: 0.18, heavy: false }),
  drop: profile({ act: 'melee/claw-swipe', windup: 0.46, freeze: 0.03, recovery: 0, coil: 0.3, release: 0.8, follow: 6, lift: 0, turn: 0.08, lean: 0.1, heavy: false }),
  lob: profile({ act: 'melee/spear-sweep', windup: 0.56, freeze: 0.12, recovery: 0, coil: 0.55, release: 1, follow: 14, lift: 0.16, turn: 0.1, lean: -0.12, heavy: false }),
  boast: profile({ act: 'melee/spin-slash', windup: 0.46, freeze: 0.12, recovery: 0.12, coil: 0.65, release: 1.2, follow: 14, lift: 0.03, turn: 0.55, lean: 0.12, heavy: false }),
  rboast: profile({ act: 'melee/spin-slash', windup: 0.46, freeze: 0.12, recovery: 0.12, coil: 0.65, release: 1.2, follow: 14, lift: 0.03, turn: 0.55, lean: 0.12, heavy: false }),
  volley: profile({ act: 'melee/double-slash', windup: 0.42, freeze: 0.05, recovery: 0.12, coil: 0.25, release: 1, follow: 5, lift: 0, turn: 0.1, lean: 0.08, heavy: false }),
  overhead: profile({ act: 'moves/dash-strike', windup: 0.5, freeze: 0.17, recovery: 0, coil: 0.9, release: 1.7, follow: 16, lift: 0.08, turn: 0.15, lean: 0.28, heavy: true }),
};

/** 擊球事件對應的揮拍型態：高壓、截擊優先於球路鍵；發球用 drive 的手感 */
export function strokeOf(key: ShotKeyName, hit?: { volley: boolean; overhead: boolean } | null): StrokeKind {
  if (hit?.overhead) return 'overhead';
  if (hit?.volley) return 'volley';
  return key;
}

/** 擊球停格幀數：時機完美 +1、失準 -1，夾在 2～6 */
export function hitstopFrames(e: Extract<SimEvent, { type: 'hit' }>, key: ShotKeyName): number {
  const base = STROKES[strokeOf(key, e)].hitstop;
  const bonus = e.quality === 'perfect' ? 1 : e.quality === 'loose' ? -1 : 0;
  const reach = e.reach === 'dive' ? -1 : 0;
  return Math.max(2, Math.min(6, base + bonus + reach));
}

/** sprite 的表現層變形：全部疊在 sim 位置上，不回寫 sim */
export interface MotionTransform {
  /** 畫面橫向位移（m，正值往畫面右） */
  dx: number;
  /** 垂直位移（m） */
  dy: number;
  /** 傾斜（rad，正值逆時針，以腳底為軸） */
  tilt: number;
  /** 橫向、縱向縮放 */
  sx: number;
  sy: number;
  /** 動畫播放速度倍率（體力低時變慢） */
  rate: number;
  /** 殘影強度 0～1 */
  ghost: number;
  /** 準備姿勢：球快到時先擺出引拍的第一張 */
  ready: number;
}

export const NEUTRAL: MotionTransform = { dx: 0, dy: 0, tilt: 0, sx: 1, sy: 1, rate: 1, ghost: 0, ready: 0 };

/** 最近一次擊球（表現層記住，用來播收拍） */
export interface LastHit {
  stroke: StrokeKind;
  quality: Quality;
  /** -1 最早 .. 1 最晚 */
  offset: number;
  reach: Reach;
  /** 擊球後經過的 tick */
  age: number;
}

export interface MotionInput {
  player: Player;
  prevPlayer: Player;
  /** 畫面上的左右：+1 = 揮拍側在畫面右，-1 = 畫面左（已依正反面鏡像） */
  hand: 1 | -1;
  /** 球員背對鏡頭（看得到背面）時 true */
  backView: boolean;
  last: LastHit | null;
  /** 0～1：球靠近、即將可擊球的程度 */
  incoming: number;
  /** 經過時間（秒），給呼吸與步伐節奏 */
  time: number;
  style: MotionStyle;
}

const ease = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

/** 揮拍的幀進度：引拍段依球路的 release 曲線走到接觸幀，之後線性收完 */
export function swingProgress(stroke: StrokeKind, swingT: number, frames: number, contactFrame: number): number {
  const p = STROKES[stroke];
  const t = Math.max(0, swingT);
  const end = (frames - 0.001) / frames;
  const f = t < SWING_SWEET
    ? Math.pow(t / SWING_SWEET, p.release) * contactFrame
    : contactFrame + ((t - SWING_SWEET) / (SWING_TICKS - SWING_SWEET)) * (frames - contactFrame);
  return Math.min(end, f / frames);
}

function windupPose(m: MotionTransform, pl: Player, input: MotionInput, s: { power: number; control: number }): void {
  const stroke = strokeOf(pl.key);
  const p = STROKES[stroke];
  const coil = p.coil * s.power;
  const k = pl.swingT < SWING_SWEET ? Math.sin((pl.swingT / SWING_SWEET) * Math.PI * 0.5) : 0;
  const into = pl.swingT < SWING_SWEET ? 1 - k * 0.15 : 0;
  m.tilt += input.hand * coil * 0.22 * k * into;
  m.sy *= 1 - coil * 0.12 * k;
  m.sx *= 1 + coil * 0.08 * k - p.turn * 0.35 * k;
  m.dx -= input.hand * coil * 0.08 * k;
  if (stroke === 'lob') m.dy -= 0.06 * k;
}

function followPose(m: MotionTransform, last: LastHit, input: MotionInput, s: { power: number; control: number }): void {
  const p = STROKES[last.stroke];
  const clean = last.quality === 'perfect' ? 1 : last.quality === 'good' ? 0.8 : 0.45;
  const length = p.follow * (0.6 + 0.4 * clean) * s.power;
  if (last.age > length) return;
  const u = last.age / Math.max(1, length);
  const swing = Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5) * (1 - ease(clamp01((u - 0.55) / 0.45)));
  const dir = -input.hand;
  m.tilt += dir * p.lean * swing * clean;
  m.sx *= 1 + p.turn * 0.3 * swing * (input.backView ? 1 : -1) * 0.5;
  m.dx += dir * 0.1 * swing * (p.heavy ? 1.4 : 1);
  m.dy += p.lift * swing * clean;
  if (p.heavy) {
    m.sy *= 1 - 0.1 * swing;
    m.sx *= 1 + 0.06 * swing;
  }
  if (last.stroke === 'drop') m.sy *= 1 + 0.03 * swing;
  if (clean < 0.6) {
    const wobble = Math.sin(last.age * 0.9) * (1 - u) * 0.09 * (1 - s.control * 0.4);
    m.tilt += wobble + Math.sign(last.offset || 1) * 0.08 * (1 - u);
  }
  m.ghost = Math.max(m.ghost, p.heavy && clean >= 0.8 ? 1 - u : 0);
}

function footwork(m: MotionTransform, input: MotionInput, s: { speed: number }): void {
  const pl = input.player;
  const prev = input.prevPlayer;
  const v = Math.hypot(pl.vx, pl.vz);
  const accel = v - Math.hypot(prev.vx, prev.vz);
  if (pl.split > 0) {
    const u = 1 - pl.split / SPLIT_TICKS;
    m.dy += Math.sin(Math.min(1, u * 2.2) * Math.PI) * 0.13;
    m.sy *= u > 0.45 && u < 0.7 ? 0.92 : 1;
  }
  if (accel > 0.004 && v > 0.04 && pl.skid === 0) {
    m.tilt -= Math.sign(pl.vx || 0) * Math.min(0.2, accel * 14) * s.speed;
    m.sy *= 1 - Math.min(0.05, accel * 3);
  }
  if (pl.skid > 0) {
    m.tilt += Math.sign(pl.vx || 0) * 0.16;
    m.sy *= 0.93;
    m.sx *= 1.05;
  }
  if (pl.clearT > 0 && pl.recover === 0 && pl.swingT < 0) {
    m.dy += Math.abs(Math.sin(input.time * 18)) * 0.025;
  }
  if (pl.anim === 'lunge') {
    const u = 1 - pl.recover / LUNGE_RECOVER_TICKS;
    const hold = u < 0.55 ? 1 : 1 - ease((u - 0.55) / 0.45);
    m.sy *= 1 - 0.14 * hold;
    m.sx *= 1 + 0.1 * hold * s.speed;
    m.dx += input.hand * 0.12 * hold;
  }
  if (pl.anim === 'dive') {
    const u = 1 - pl.recover / DIVE_RECOVER_TICKS;
    const down = u < 0.18 ? ease(u / 0.18) : u < 0.6 ? 1 : 1 - ease((u - 0.6) / 0.4);
    m.tilt += input.hand * -1.1 * down;
    m.sy *= 1 - 0.25 * down;
    m.dx += input.hand * 0.35 * down;
    if (u >= 0.15 && u < 0.24) m.sy *= 0.88;
  }
  const tired = clamp01((STAMINA_LOW - pl.stamina) / STAMINA_LOW);
  if (tired > 0) {
    m.rate *= 1 - 0.25 * tired;
    if (pl.anim === 'idle' || pl.anim === 'shuffle') {
      const breath = Math.sin(input.time * Math.PI * 2 * 0.8);
      m.sy *= 1 + breath * 0.03 * tired;
      m.tilt += 0.06 * tired;
      m.dy -= 0.03 * tired;
    }
  }
}

/**
 * 依 sim 狀態算出這一幀的表現層變形。純函式：同樣的 sim 狀態與 last 在兩台線上客戶端得到同樣的姿勢。
 */
export function motionOf(input: MotionInput): MotionTransform {
  const m: MotionTransform = { ...NEUTRAL };
  const pl = input.player;
  const scales = STYLE_SCALES[input.style];
  if (pl.swingT >= 0 && !pl.serving) windupPose(m, pl, input, scales);
  if (input.last && (pl.swingT < 0 || pl.swingT >= SWING_SWEET)) followPose(m, input.last, input, scales);
  footwork(m, input, scales);
  if (pl.swingT < 0 && pl.recover === 0 && input.incoming > 0) {
    m.ready = input.incoming;
    m.sy *= 1 - 0.05 * input.incoming;
    m.tilt += input.hand * 0.05 * input.incoming;
  }
  return m;
}
