import { tr } from '../i18n';
import { integrateBall } from '../sim/physics';
import { GOOD_FACTOR } from '../sim/shots';
import type { Ball, Reach, ShotType, Variant } from '../sim/types';

export type Timing = 'early' | 'perfect' | 'late';

/** |offset| at or below this counts as perfect timing. */
export const PERFECT_WINDOW = 0.25;

export const TIMING_TEXT: Record<Timing, string> = { early: tr('太早'), perfect: tr('完美！'), late: tr('太晚') };

/** Timing of a hit from the sim's swing offset (-1 earliest .. 1 latest, 0 = sweet spot) and the contact's perfect half-width. */
export function timingOf(offset: number, window = PERFECT_WINDOW): Timing {
  if (Math.abs(offset) <= window) return 'perfect';
  return offset < 0 ? 'early' : 'late';
}

/** Where the ball next touches the floor, projected with the shared physics; null if not within `maxTicks`. */
export function predictLanding(ball: Ball, maxTicks = 300): { x: number; z: number } | null {
  const body = { p: { ...ball.p }, v: { ...ball.v }, spin: { ...ball.spin }, heat: ball.heat };
  for (let k = 0; k < maxTicks; k++) {
    for (const c of integrateBall(body)) if (c.kind === 'floor') return { x: c.x, z: c.z };
  }
  return null;
}

/** One render frame at 60fps, in milliseconds. Hit-stop lengths are counted in these frames. */
export const FRAME_MS = 1000 / 60;

export const SHOT_NAME: Record<ShotType, string> = {
  serve: tr('發球'), drive: tr('直線'), cross: tr('斜線'), drop: tr('短球'), lob: tr('高球'), kill: tr('殺球'), boast: tr('反角'), rboast: tr('逆反角'), bwboast: tr('後牆球'), retrieve: tr('救球'),
};
export const VARIANT_NAME: Record<Variant, string> = { slice: tr('切削'), disguise: tr('假動作短球'), smash: tr('跳殺'), deception: tr('欺敵') };
const REACH_NAME: Partial<Record<Reach, string>> = { lunge: tr('弓步'), dive: tr('飛撲') };

export interface HitTags {
  readonly shot: ShotType;
  readonly reach: Reach;
  readonly variant: Variant | null;
  readonly denied: boolean;
  readonly volley: boolean;
  readonly overhead: boolean;
}

/** Short description of a hit for the timing ring: shot, then volley / overhead / reach / variant tags. */
export function hitDetail(h: HitTags): string {
  const parts: string[] = [h.variant ? VARIANT_NAME[h.variant] : SHOT_NAME[h.shot]];
  if (h.overhead) parts.push(tr('高壓'));
  else if (h.volley) parts.push(tr('截擊'));
  const reach = REACH_NAME[h.reach];
  if (reach) parts.push(reach);
  if (h.denied) parts.push(tr('氣勢不足，打出一般球'));
  return parts.join(tr('・'));
}

/** Timing ring geometry: offsets -1..1 map onto a half circle from the left end over the top to the right end. */
export const RING = { cx: 60, cy: 60, r: 48 } as const;

const clampUnit = (v: number): number => Math.max(-1, Math.min(1, v));

export function ringPoint(offset: number): { x: number; y: number } {
  const a = Math.PI * (1 - (clampUnit(offset) + 1) / 2);
  return { x: +(RING.cx + RING.r * Math.cos(a)).toFixed(2), y: +(RING.cy - RING.r * Math.sin(a)).toFixed(2) };
}

/** SVG path of the ring between two offsets. */
export function ringArc(from: number, to: number): string {
  const a = ringPoint(Math.min(from, to));
  const b = ringPoint(Math.max(from, to));
  return `M ${a.x} ${a.y} A ${RING.r} ${RING.r} 0 0 1 ${b.x} ${b.y}`;
}

/** The perfect and good zones of a contact as ring paths. */
export function ringZones(window: number): { perfect: string; good: string } {
  return { perfect: ringArc(-window, window), good: ringArc(-window * GOOD_FACTOR, window * GOOD_FACTOR) };
}
