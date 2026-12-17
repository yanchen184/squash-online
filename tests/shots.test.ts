import { describe, expect, it } from 'vitest';
import { COURT_W, CENTER_X } from '../src/sim/constants';
import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, IN_SWING } from '../src/sim/input';
import { firstBounceDepth, planShot, shotTypeFor } from '../src/sim/shots';
import type { ShotType } from '../src/sim/types';
import { rallyWith, runToRallyEnd } from './helpers';

describe('direction held at the swing picks the shot', () => {
  const mid = CENTER_X;
  it.each([
    [0, mid, 'drive'],
    [IN_SWING, mid, 'drive'],
    [IN_LEFT, mid, 'cross'],
    [IN_RIGHT, mid, 'cross'],
    [IN_FORWARD, mid, 'drop'],
    [IN_BACK, mid, 'lob'],
    [IN_FORWARD | IN_LEFT, mid, 'drop'],
    [IN_BACK | IN_RIGHT, mid, 'lob'],
    [IN_FORWARD | IN_BACK, mid, 'drive'],
    [IN_FORWARD, 0.6, 'boast'],
    [IN_FORWARD, COURT_W - 0.6, 'boast'],
  ] as [number, number, ShotType][])('bits %i at x=%f → %s', (bits, x, shot) => {
    expect(shotTypeFor(bits, x)).toBe(shot);
  });
});

describe('a sweet-spot shot from mid-court is legal and lands where its type says', () => {
  const contact = { x: 2.2, y: 0.8, z: 6.6 };
  const cases: [ShotType, (z: number) => boolean][] = [
    ['drive', (z) => z > 5.5],
    ['cross', (z) => z > 5.5],
    ['drop', (z) => z < 3.2],
    ['lob', (z) => z > 7],
    ['boast', (z) => z < 5],
  ];
  it.each(cases)('%s', (type, depthOk) => {
    const { v, spin } = planShot(type, contact, 0);
    const s = rallyWith({ p: contact, v, spin, shot: type });
    const { end } = runToRallyEnd(s);
    expect(end.reason).toBe('double');
    expect(end.winner).toBe(0);
    expect(depthOk(firstBounceDepth(contact, v, spin))).toBe(true);
  });

  it('an early or late swing changes the angle and the power', () => {
    const sweet = planShot('drive', contact, 0).v;
    const early = planShot('drive', contact, -0.8).v;
    const late = planShot('drive', contact, 0.8).v;
    const speed = (v: { x: number; y: number; z: number }) => Math.hypot(v.x, v.y, v.z);
    expect(early.x).not.toBeCloseTo(sweet.x, 2);
    expect(late.x).not.toBeCloseTo(early.x, 2);
    expect(speed(early)).toBeLessThan(speed(sweet));
    expect(speed(late)).toBeLessThan(speed(sweet));
  });
});

describe('shot spin', () => {
  it('drops are cut and drives roll forward', () => {
    const contact = { x: 1.2, y: 0.8, z: 6 };
    expect(planShot('drop', contact, 0).spin.top).toBe(-0.8);
    expect(planShot('drive', contact, 0).spin.top).toBe(0.2);
  });
});
