/** 球衣換色：把球衣色相帶內的像素轉到新色相，其他像素（皮膚、白、黑、球拍）不動。 */

export interface KitColor {
  id: string;
  label: string;
  /** 目標色相（0–360） */
  hue: number;
}

export interface PlayerKitSpec {
  /** 原始球衣色相中心（0–360） */
  sourceHue: number;
  /** 色相容許半寬（度） */
  tolerance: number;
  kits: KitColor[];
}

export const PLAYER_KITS: Record<string, PlayerKitSpec> = {
  kai: {
    sourceHue: 174,
    tolerance: 22,
    kits: [
      { id: 'teal', label: '湖水綠（原色）', hue: 174 },
      { id: 'crimson', label: '緋紅', hue: 352 },
      { id: 'cobalt', label: '鈷藍', hue: 218 },
    ],
  },
  mira: {
    sourceHue: 258,
    tolerance: 22,
    kits: [
      { id: 'violet', label: '紫羅蘭（原色）', hue: 258 },
      { id: 'emerald', label: '翡翠綠', hue: 150 },
      { id: 'amber', label: '琥珀橘', hue: 32 },
    ],
  },
};

/** 像素角色不換球衣色：只有一套原色 */
const BASE_KIT: PlayerKitSpec = { sourceHue: 0, tolerance: 0, kits: [{ id: 'base', label: '原色', hue: 0 }] };

export function kitSpecOf(player: string): PlayerKitSpec {
  return PLAYER_KITS[player] ?? BASE_KIT;
}

const MIN_SATURATION = 0.28;
const MIN_VALUE = 0.18;

function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  return [h, max === 0 ? 0 : d / max, max];
}

export function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] =
    hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = v - c;
  return [Math.round((r1 + m) * 255), Math.round((g1 + m) * 255), Math.round((b1 + m) * 255)];
}

/** 回傳換色後的新像素陣列（RGBA），不修改輸入 */
export function recolorPixels(src: Uint8ClampedArray, spec: PlayerKitSpec, targetHue: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  if (hueDistance(spec.sourceHue, targetHue) < 1) return out;
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] === 0) continue;
    const [h, s, v] = rgbToHsv(out[i], out[i + 1], out[i + 2]);
    if (s < MIN_SATURATION || v < MIN_VALUE) continue;
    if (hueDistance(h, spec.sourceHue) > spec.tolerance) continue;
    const shifted = targetHue + (h - spec.sourceHue);
    const [r, g, b] = hsvToRgb(shifted, s, v);
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
  }
  return out;
}
