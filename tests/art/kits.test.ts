import { describe, expect, it } from 'vitest';
import { PLAYER_KITS, hsvToRgb, recolorPixels, rgbToHsv } from '../../src/art/kits';

const px = (...rgba: number[]) => new Uint8ClampedArray(rgba);

describe('recolorPixels', () => {
  const kai = PLAYER_KITS.kai;

  it('球衣色（#19B5A5）轉到目標色相', () => {
    const out = recolorPixels(px(0x19, 0xb5, 0xa5, 255), kai, 352);
    const [h] = rgbToHsv(out[0], out[1], out[2]);
    expect(Math.min(Math.abs(h - 352), 360 - Math.abs(h - 352))).toBeLessThan(8);
  });

  it('皮膚、白色、橘色頭帶、透明像素不變', () => {
    const src = px(0xd0, 0x8a, 0x5a, 255, 250, 250, 250, 255, 0xff, 0x8a, 0x1e, 255, 0x19, 0xb5, 0xa5, 0);
    expect(Array.from(recolorPixels(src, kai, 218))).toEqual(Array.from(src));
  });

  it('不修改輸入陣列', () => {
    const src = px(0x19, 0xb5, 0xa5, 255);
    recolorPixels(src, kai, 218);
    expect(Array.from(src)).toEqual([0x19, 0xb5, 0xa5, 255]);
  });

  it('HSV 來回轉換誤差在 1 以內', () => {
    for (const [r, g, b] of [[0x7b, 0x4d, 0xff], [10, 200, 30], [255, 212, 0]]) {
      const back = hsvToRgb(...rgbToHsv(r, g, b));
      expect(Math.abs(back[0] - r) + Math.abs(back[1] - g) + Math.abs(back[2] - b)).toBeLessThanOrEqual(3);
    }
  });
});
