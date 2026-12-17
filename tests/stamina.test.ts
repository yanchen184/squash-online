import { describe, expect, it } from 'vitest';
import {
  STAMINA_ACCEL_AT_ZERO, STAMINA_LOW, STAMINA_MAX, STAMINA_SPEED_AT_ZERO, STAMINA_TIRED,
} from '../src/sim/constants';
import { T_SPOT } from '../src/sim/court';
import {
  hitWeight, rallyStaminaDelta, restStaminaGain, shotStaminaCost, STAMINA_STYLES, staminaAccel, staminaLevel,
  staminaMaxOf, staminaSpeed, topSpeed,
} from '../src/sim/stamina';
import type { PlayStyle } from '../src/sim/types';

const STYLES: PlayStyle[] = ['allround', 'power', 'speed', 'control'];

describe('stamina curve', () => {
  it('full speed down to STAMINA_LOW, about 0.6x at zero, never stops', () => {
    expect(staminaSpeed(STAMINA_MAX)).toBe(1);
    expect(staminaSpeed(STAMINA_LOW)).toBe(1);
    expect(staminaSpeed(STAMINA_LOW / 2)).toBeCloseTo((1 + STAMINA_SPEED_AT_ZERO) / 2, 6);
    expect(staminaSpeed(0)).toBeCloseTo(0.6, 6);
    expect(staminaSpeed(-5)).toBe(staminaSpeed(0));
  });

  it('acceleration and braking fall off with the legs', () => {
    expect(staminaAccel(STAMINA_LOW)).toBe(1);
    expect(staminaAccel(0)).toBeCloseTo(STAMINA_ACCEL_AT_ZERO, 6);
    expect(staminaAccel(0)).toBeGreaterThan(0);
  });

  it('HUD bands: ok, low under 50, tired under 20', () => {
    expect(staminaLevel(STAMINA_LOW)).toBe('ok');
    expect(staminaLevel(STAMINA_LOW - 0.01)).toBe('low');
    expect(staminaLevel(STAMINA_TIRED)).toBe('low');
    expect(staminaLevel(STAMINA_TIRED - 0.01)).toBe('tired');
    expect(STAMINA_LOW).toBe(50);
    expect(STAMINA_TIRED).toBe(20);
  });
});

describe('drain and recovery', () => {
  it('running drains, standing recovers, the T recovers faster', () => {
    expect(rallyStaminaDelta('allround', 3, 1, 1)).toBeLessThan(0);
    const still = rallyStaminaDelta('allround', 0, 1, 1);
    const onT = rallyStaminaDelta('allround', 0, T_SPOT.x, T_SPOT.z);
    expect(still).toBeGreaterThan(0);
    expect(onT).toBeGreaterThan(still);
  });

  it('between rallies recovers more the emptier the tank', () => {
    expect(restStaminaGain('allround', 10)).toBeGreaterThan(restStaminaGain('allround', 80));
    expect(restStaminaGain('allround', 80)).toBeGreaterThan(0);
  });

  it('heavy shots cost more than light ones and scale with power', () => {
    expect(hitWeight('kill', false, null)).toBe('heavy');
    expect(hitWeight('drive', true, null)).toBe('heavy');
    expect(hitWeight('drop', false, null)).toBe('light');
    expect(hitWeight('drive', false, null)).toBe('medium');
    const heavy = shotStaminaCost('allround', 'heavy');
    expect(heavy).toBeGreaterThan(shotStaminaCost('allround', 'medium'));
    expect(shotStaminaCost('allround', 'medium')).toBeGreaterThan(shotStaminaCost('allround', 'light'));
    expect(shotStaminaCost('allround', 'heavy', 0.5)).toBeCloseTo(heavy / 2, 6);
  });
});

describe('play styles', () => {
  it('every factor stays within 20% of all-round', () => {
    for (const style of STYLES) {
      const st = STAMINA_STYLES[style];
      for (const v of [st.max / STAMINA_MAX, st.speed, st.runDrain, st.regen, st.heavyHit, st.lightHit]) {
        expect(Math.abs(v - 1)).toBeLessThanOrEqual(0.2 + 1e-9);
      }
    }
  });

  it('包柏 runs fast but tires faster; 小白 has the biggest tank and cheap power shots; 吉米 recovers fast and plays light shots cheaply', () => {
    expect(topSpeed('speed', STAMINA_MAX)).toBeGreaterThan(topSpeed('allround', STAMINA_MAX));
    expect(rallyStaminaDelta('speed', 4, 1, 1)).toBeLessThan(rallyStaminaDelta('allround', 4, 1, 1));
    expect(staminaMaxOf('power')).toBeGreaterThan(STAMINA_MAX);
    expect(topSpeed('power', STAMINA_MAX)).toBeLessThan(topSpeed('allround', STAMINA_MAX));
    expect(shotStaminaCost('power', 'heavy')).toBeLessThan(shotStaminaCost('allround', 'heavy'));
    expect(restStaminaGain('control', 50)).toBeGreaterThan(restStaminaGain('allround', 50));
    expect(shotStaminaCost('control', 'light')).toBeLessThan(shotStaminaCost('allround', 'light'));
  });
});
