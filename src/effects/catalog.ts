import type { FxModule } from 'pixelfx';

/** 遊戲裡的特效名 → PixelFX 模組與參數 */
export type EffectName = 'racket' | 'racketPerfect' | 'kill' | 'front' | 'side' | 'nick' | 'tin' | 'out' | 'landing';

export interface EffectSpec {
  load: () => Promise<FxModule>;
  options: Record<string, unknown>;
  /** 每公尺幾個 PixelFX 像素（越大畫面上越小） */
  ppm: number;
  /** 粒子多、畫面大；減少動態或掉幀時改用 fallback */
  heavy: boolean;
  fallback?: EffectName;
}

const WHITE_FLASH = ['#0a1a2a', '#16324a', '#2a5a7a', '#4a8ab0', '#8cc8e8', '#d4f0ff', '#ffffff'];
const GOLD_FLASH = ['#2a1a05', '#6a4410', '#b07a1a', '#e8b030', '#ffe066', '#fff6c4', '#ffffff'];
const RED_ALERT = ['#2a0505', '#5c0a0a', '#a01414', '#e02c2c', '#ff6a50', '#ffb0a0', '#ffe8e0', '#ffffff'];

export const EFFECTS: Record<EffectName, EffectSpec> = {
  racket: { load: () => import('pixelfx/fx/impacts/hit-flash'), options: { palette: WHITE_FLASH, lines: 5 }, ppm: 190, heavy: false },
  racketPerfect: { load: () => import('pixelfx/fx/impacts/hit-flash'), options: { palette: GOLD_FLASH, lines: 9 }, ppm: 150, heavy: false },
  kill: { load: () => import('pixelfx/fx/impacts/blunt-hit'), options: { height: 18 }, ppm: 130, heavy: true, fallback: 'racketPerfect' },
  front: { load: () => import('pixelfx/fx/impacts/hit-spark'), options: { height: 0, aim: -Math.PI / 2 }, ppm: 170, heavy: false },
  side: { load: () => import('pixelfx/fx/impacts/ricochet'), options: {}, ppm: 190, heavy: false },
  nick: { load: () => import('pixelfx/fx/impacts/crit-hit'), options: { height: 6 }, ppm: 140, heavy: true, fallback: 'front' },
  tin: { load: () => import('pixelfx/fx/impacts/parry'), options: { height: 10 }, ppm: 150, heavy: false },
  out: { load: () => import('pixelfx/fx/ui/exclamation'), options: { palette: RED_ALERT }, ppm: 140, heavy: false },
  landing: { load: () => import('pixelfx/fx/impacts/heavy-landing'), options: {}, ppm: 150, heavy: true, fallback: undefined },
};

/** 實際要播的特效：精簡模式下重特效換成 fallback，沒有 fallback 的不播 */
export function resolveEffect(name: EffectName, lite: boolean): EffectName | null {
  const spec = EFFECTS[name];
  if (!lite || !spec.heavy) return name;
  return spec.fallback ?? null;
}
