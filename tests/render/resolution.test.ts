import { describe, expect, it } from 'vitest';
import { AdaptiveResolution, RAISE_AFTER } from '../../src/render/resolution';

function feed(r: AdaptiveResolution, fps: number, seconds: number): (number | null)[] {
  const out: (number | null)[] = [];
  for (let i = 0; i < fps * seconds; i += 1) out.push(r.sample(1000 / fps));
  return out.filter((v) => v !== null);
}

describe('AdaptiveResolution', () => {
  it('60 fps 時維持原 pixel ratio', () => {
    const r = new AdaptiveResolution(2);
    expect(feed(r, 60, 5)).toEqual([]);
    expect(r.current).toBe(2);
  });

  it('幀率不足時每秒降 0.25，最低 0.5', () => {
    const r = new AdaptiveResolution(1);
    expect(feed(r, 20, 5)).toEqual([0.75, 0.5]);
    expect(r.current).toBe(0.5);
  });

  it(`連續 ${RAISE_AFTER} 秒順暢才升回，不超過上限`, () => {
    const r = new AdaptiveResolution(1);
    feed(r, 20, 1);
    expect(r.current).toBe(0.75);
    expect(feed(r, 60, RAISE_AFTER - 1)).toEqual([]);
    expect(feed(r, 60, 1.5)).toEqual([1]);
    expect(feed(r, 60, RAISE_AFTER * 2)).toEqual([]);
  });

  it('單幀卡頓（切分頁、載貼圖）不列入統計', () => {
    const r = new AdaptiveResolution(1);
    for (let i = 0; i < 20; i += 1) expect(r.sample(5000)).toBeNull();
    expect(r.current).toBe(1);
  });
});
