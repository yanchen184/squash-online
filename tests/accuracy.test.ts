import { describe, expect, it } from 'vitest';
import { controlRating, scatterIn, spreadRadius, wobbleOf, SPREAD_MAX, SPREAD_MIN, type SpreadInput } from '../src/sim/accuracy';
import { IN_WOBBLE_SHIFT } from '../src/sim/input';
import { STAMINA_STYLES } from '../src/sim/stamina';
import { REACH } from '../src/sim/constants';
import { wobbleLevel } from '../src/game/pull';
import { taperedPath } from '../src/game/pullview';
import type { PlayStyle } from '../src/sim/types';

const clean = (style: PlayStyle): SpreadInput => ({
  style, stamina: STAMINA_STYLES[style].max, offset: 0, distance: REACH * 0.65, reach: 'normal', wobble: 0,
});

describe('landing accuracy circle', () => {
  it('control style has the smallest circle and the top control rating', () => {
    const styles: PlayStyle[] = ['allround', 'power', 'speed', 'control'];
    const radii = styles.map((st) => spreadRadius(clean(st)));
    expect(Math.min(...radii)).toBe(spreadRadius(clean('control')));
    expect(controlRating('control')).toBe(1);
    expect(controlRating('power')).toBe(0);
  });

  it('grows with fatigue, bad timing, wobble, bad distance and stretching', () => {
    const base = spreadRadius(clean('allround'));
    expect(spreadRadius({ ...clean('allround'), stamina: 20 })).toBeGreaterThan(base);
    expect(spreadRadius({ ...clean('allround'), offset: 0.8 })).toBeGreaterThan(base);
    expect(spreadRadius({ ...clean('allround'), wobble: 2 })).toBeGreaterThan(base);
    expect(spreadRadius({ ...clean('allround'), distance: REACH * 1.1 })).toBeGreaterThan(base);
    expect(spreadRadius({ ...clean('allround'), reach: 'dive' })).toBeGreaterThan(base);
  });

  it('stays within its bounds', () => {
    const worst = spreadRadius({ style: 'power', stamina: 0, offset: 1, distance: REACH * 2, reach: 'dive', wobble: 3 });
    expect(worst).toBeLessThanOrEqual(SPREAD_MAX);
    expect(spreadRadius(clean('control'))).toBeGreaterThanOrEqual(SPREAD_MIN);
  });

  it('scatters inside the disk, deterministically', () => {
    for (let i = 0; i < 50; i++) {
      const u1 = (i * 0.37) % 1;
      const u2 = (i * 0.61) % 1;
      const p = scatterIn(0.5, u1, u2);
      expect(Math.hypot(p.dx, p.dz)).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(scatterIn(0.5, u1, u2)).toEqual(p);
    }
  });

  it('reads the wobble level from the input bits', () => {
    expect(wobbleOf(0)).toBe(0);
    expect(wobbleOf(2 << IN_WOBBLE_SHIFT)).toBe(2);
    expect(wobbleOf((3 << IN_WOBBLE_SHIFT) | 1)).toBe(3);
  });
});

describe('swipe wobble and trail', () => {
  const line = Array.from({ length: 10 }, (_, i) => ({ x: 0, y: -i * 10 }));

  it('a straight pull has no wobble, a zigzag pull does', () => {
    expect(wobbleLevel(line)).toBe(0);
    const zigzag = line.map((p, i) => ({ x: i % 2 ? 30 : -30, y: p.y }));
    expect(wobbleLevel(zigzag)).toBe(3);
  });

  it('a short pull never counts as wobbly', () => {
    expect(wobbleLevel([{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 0, y: -10 }])).toBe(0);
  });

  it('builds a closed trail polygon that is wider at the finger', () => {
    expect(taperedPath([{ x: 0, y: 0 }])).toBe('');
    const d = taperedPath(line);
    expect(d.startsWith('M')).toBe(true);
    expect(d.trim().endsWith('Z')).toBe(true);
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const xs: number[] = [];
    for (let i = 0; i < nums.length; i += 2) xs.push(nums[i]!);
    const tailWidth = Math.abs(xs[0]! - xs[xs.length - 1]!);
    const headWidth = Math.abs(xs[line.length - 1]! - xs[line.length]!);
    expect(headWidth).toBeGreaterThan(tailWidth);
  });
});
