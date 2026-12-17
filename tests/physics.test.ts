import { describe, expect, test } from 'vitest';
import { BALL_RADIUS, FRONT_RESTITUTION, HEAT_BOUNCE } from '../src/sim/constants';
import { integrateBall, type BallBody, type Contact } from '../src/sim/physics';

function flyUntil(body: BallBody, kind: string, maxTicks = 300): { body: BallBody; hit: Contact } {
  for (let i = 0; i < maxTicks; i++) {
    const hit = integrateBall(body).find((c) => c.kind === kind);
    if (hit) return { body, hit };
  }
  throw new Error(`no ${kind} contact`);
}

const floorDrop = (top: number): number => {
  const { body } = flyUntil({ p: { x: 3, y: 1.2, z: 5 }, v: { x: 0, y: -2, z: 6 }, spin: { top, side: 0 }, heat: 0 }, 'floor');
  return body.v.z;
};

describe('ball physics', () => {
  test('front wall returns 10 m/s at 7.4 m/s', () => {
    const { body } = flyUntil({ p: { x: 3, y: 2, z: 0.5 }, v: { x: 0, y: 0, z: -10 } }, 'front');
    expect(body.v.z).toBeCloseTo(10 * FRONT_RESTITUTION, 0);
    expect(body.v.z).toBeGreaterThan(7.2);
    expect(body.v.z).toBeLessThan(7.5);
  });

  test('backspin grips the floor and topspin skids on', () => {
    const flat = floorDrop(0);
    expect(floorDrop(-0.8)).toBeLessThan(flat);
    expect(floorDrop(0.6)).toBeGreaterThan(flat);
  });

  test('spin decays at each contact', () => {
    const body: BallBody = { p: { x: 3, y: 2, z: 0.5 }, v: { x: 0, y: 0, z: -10 }, spin: { top: 1, side: 0.5 }, heat: 0 };
    flyUntil(body, 'front');
    expect(body.spin!.top).toBeCloseTo(0.55, 5);
    expect(body.spin!.side).toBeCloseTo(0.275, 5);
  });

  test('a hot ball bounces higher', () => {
    const bounce = (heat: number): number => flyUntil({ p: { x: 3, y: 1, z: 5 }, v: { x: 0, y: -6, z: 0 }, heat }, 'floor').body.v.y;
    expect(bounce(1) - bounce(0)).toBeCloseTo(6 * HEAT_BOUNCE, 0);
    expect(bounce(1)).toBeGreaterThan(bounce(0));
  });

  test('ball never leaves the court', () => {
    const body: BallBody = { p: { x: 3, y: 1, z: 5 }, v: { x: 9, y: 4, z: -14 }, spin: { top: 0.3, side: 0.4 } };
    for (let i = 0; i < 600; i++) {
      integrateBall(body);
      expect(body.p.y).toBeGreaterThanOrEqual(BALL_RADIUS - 1e-9);
      expect(body.p.z).toBeGreaterThanOrEqual(BALL_RADIUS - 1e-9);
    }
  });
});
