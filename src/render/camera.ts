import { CENTER_X, COURT_L } from '../sim/constants';

export interface CameraPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

/** 比賽鏡頭：在後牆後上方往前牆看；camX 跟著自己的球員左右移 */
export function playPose(portrait: boolean, camX: number): CameraPose {
  return {
    position: { x: camX, y: portrait ? 6.2 : 5.1, z: COURT_L + (portrait ? 4.6 : 3.9) },
    target: { x: CENTER_X + (camX - CENTER_X) * 0.5, y: 0.9, z: portrait ? 3.6 : 3.2 },
  };
}

/** 開場鏡頭：站在前場往後牆看，看得到玻璃後的看台 */
export const ESTABLISH_POSE: CameraPose = {
  position: { x: CENTER_X + 1.2, y: 2.6, z: 1.4 },
  target: { x: CENTER_X, y: 1.6, z: COURT_L + 1.5 },
};

/** 開場鏡頭總長（秒）與停在開場位置的秒數 */
export const ESTABLISH_SECONDS = 2.6;
export const ESTABLISH_HOLD = 0.9;

/** 開場經過 t 秒時，從開場鏡頭移到比賽鏡頭的比例（0..1，smoothstep） */
export function establishBlend(t: number): number {
  const k = Math.min(1, Math.max(0, (t - ESTABLISH_HOLD) / (ESTABLISH_SECONDS - ESTABLISH_HOLD)));
  return k * k * (3 - 2 * k);
}
