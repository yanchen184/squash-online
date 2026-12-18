import { describe, expect, test } from 'vitest';
import { PULL_FAST, PULL_LONG, PULL_SHORT, PULL_SLOW, PullTracker, pullLabel, shotFromPull } from '../src/game/pull';
import { arrived, ARRIVE_RADIUS, clampSpot, steerBits } from '../src/game/steer';
import { defaultSettings, parseSettings } from '../src/game/settings';
import { instructionFor, LESSONS } from '../src/game/tutorial';
import { IN_BACK, IN_FORWARD, IN_GLIDE, IN_LEFT, IN_RIGHT } from '../src/sim/input';
import { idlePlayer, movePlayer, speedOf } from '../src/sim/player';
import { COURT_L, COURT_W, TICK_RATE } from '../src/sim/constants';

const FAR_BALL = { x: 3.2, y: 1, z: 2 };
const R = 120;

/** Pull of a given length (share of R) at a screen angle (degrees clockwise from up) and speed (radii per second). */
function pull(length: number, angleDeg: number, speedR: number): { dx: number; dy: number; speed: number } {
  const a = (angleDeg * Math.PI) / 180;
  return { dx: Math.sin(a) * length * R, dy: -Math.cos(a) * length * R, speed: speedR * R };
}

describe('tap to move', () => {
  const cases: [string, { x: number; z: number }, { x: number; z: number }][] = [
    ['T to back left corner', { x: 3.2, z: 5.5 }, { x: 1.2, z: 8.6 }],
    ['back to front right', { x: 3.2, z: 8.5 }, { x: 5.3, z: 2.0 }],
    ['short step sideways', { x: 3.2, z: 5.5 }, { x: 3.8, z: 5.5 }],
    ['long run forward', { x: 1.0, z: 9.0 }, { x: 1.0, z: 1.2 }],
    ['diagonal across', { x: 5.6, z: 1.5 }, { x: 0.9, z: 8.9 }],
  ];
  for (const [name, from, to] of cases) {
    test(`${name}: stops on the spot without running past it`, () => {
      const pl = idlePlayer(from.x, from.z, true);
      let ticks = 0;
      let closest = Infinity;
      while (!arrived(pl, to) && ticks < TICK_RATE * 6) {
        movePlayer(pl, steerBits(pl, to), false, FAR_BALL);
        closest = Math.min(closest, Math.hypot(to.x - pl.x, to.z - pl.z));
        ticks += 1;
      }
      expect(arrived(pl, to)).toBe(true);
      expect(Math.hypot(to.x - pl.x, to.z - pl.z)).toBeLessThanOrEqual(ARRIVE_RADIUS);
      // No overshoot: once at the target the player does not end up further than the arrive radius.
      for (let i = 0; i < 30; i++) movePlayer(pl, 0, false, FAR_BALL);
      expect(Math.hypot(to.x - pl.x, to.z - pl.z)).toBeLessThanOrEqual(ARRIVE_RADIUS + 0.12);
      expect(speedOf(pl)).toBeLessThan(0.05);
      expect(ticks / TICK_RATE).toBeLessThan(4);
    });
  }

  test('steers with absolute court directions', () => {
    const pl = idlePlayer(3, 5, true);
    expect(steerBits(pl, { x: 5, z: 5 })).toBe(IN_RIGHT | IN_GLIDE);
    expect(steerBits(pl, { x: 1, z: 5 })).toBe(IN_LEFT | IN_GLIDE);
    expect(steerBits(pl, { x: 3, z: 2 })).toBe(IN_FORWARD | IN_GLIDE);
    expect(steerBits(pl, { x: 3, z: 8 })).toBe(IN_BACK | IN_GLIDE);
    expect(steerBits(pl, { x: 3.05, z: 5.05 })).toBe(0);
  });

  test('targets outside the court are pulled inside', () => {
    const s = clampSpot({ x: -2, z: 40 });
    expect(s.x).toBeGreaterThan(0);
    expect(s.z).toBeLessThan(COURT_L);
    expect(clampSpot({ x: 99, z: -3 }).x).toBeLessThan(COURT_W);
  });
});

describe('pull to swing', () => {
  const ballLeft = 1.2;
  const ballRight = 5.0;
  const slow = PULL_SLOW / 2;
  const mid = (PULL_SLOW + PULL_FAST) / 2;
  const fast = PULL_FAST * 1.5;
  const short = PULL_SHORT / 2;
  const middle = (PULL_SHORT + PULL_LONG) / 2;
  const long = 0.95;

  test('short and slow is a drop, a quicker short pull is a drive', () => {
    expect(shotFromPull(pull(short, 0, slow), ballLeft, R).key).toBe('drop');
    expect(shotFromPull(pull(short, 0, mid), ballLeft, R)).toMatchObject({ key: 'drive', bits: 0 });
    expect(shotFromPull(pull(short, 0, fast), ballLeft, R).key).toBe('drive');
  });

  test('a middle pull is a drive; long and slow is a lob, long and fast a kill', () => {
    expect(shotFromPull(pull(middle, 0, mid), ballLeft, R)).toMatchObject({ key: 'drive', bits: 0, height: 'mid' });
    expect(shotFromPull(pull(middle, 0, fast), ballLeft, R).key).toBe('drive');
    expect(shotFromPull(pull(long, 0, slow), ballLeft, R)).toMatchObject({ key: 'lob', height: 'high' });
    expect(shotFromPull(pull(long, 0, mid), ballLeft, R).key).toBe('lob');
    const hard = shotFromPull(pull(long, 0, fast), ballLeft, R);
    expect(hard).toMatchObject({ key: 'kill', bits: 0 });
    expect(pullLabel(hard)).toBe('殺球．高．快');
  });

  test('faster pulls carry more power', () => {
    const a = shotFromPull(pull(middle, 0, slow), ballLeft, R);
    const b = shotFromPull(pull(middle, 0, fast), ballLeft, R);
    expect(b.power).toBeGreaterThan(a.power);
    expect(b.pace).toBe('fast');
    expect(a.pace).toBe('slow');
  });

  test('the pull direction aims the ball: across the court is a cross', () => {
    const cross = shotFromPull(pull(middle, 35, mid), ballLeft, R);
    expect(cross.bits & IN_RIGHT).toBe(IN_RIGHT);
    expect(cross.cross).toBe(true);
    expect(pullLabel(cross)).toContain('斜線');
    const straight = shotFromPull(pull(middle, -35, mid), ballLeft, R);
    expect(straight.bits & IN_LEFT).toBe(IN_LEFT);
    expect(straight.cross).toBe(false);
    expect(shotFromPull(pull(middle, 5, mid), ballLeft, R).bits & (IN_LEFT | IN_RIGHT)).toBe(0);
  });

  test('sideways pulls play boasts into the wall they point at', () => {
    expect(shotFromPull(pull(middle, -90, mid), ballLeft, R).key).toBe('boast');
    expect(shotFromPull(pull(middle, 90, mid), ballLeft, R).key).toBe('rboast');
    expect(shotFromPull(pull(middle, 90, mid), ballRight, R).key).toBe('boast');
    expect(shotFromPull(pull(middle, 180, mid), ballRight, R).key).toBe('boast');
  });

  test('all six shot keys come from pulls', () => {
    const keys = new Set([
      shotFromPull(pull(short, 0, slow), ballLeft, R).key,
      shotFromPull(pull(long, 0, fast), ballLeft, R).key,
      shotFromPull(pull(middle, 0, mid), ballLeft, R).key,
      shotFromPull(pull(long, 0, slow), ballLeft, R).key,
      shotFromPull(pull(middle, -90, mid), ballLeft, R).key,
      shotFromPull(pull(middle, 90, mid), ballLeft, R).key,
    ]);
    expect([...keys].sort()).toEqual(['boast', 'drive', 'drop', 'kill', 'lob', 'rboast']);
  });

  test('tracker speed comes from the last samples; holding still is slow', () => {
    const t = new PullTracker(100, 300, 0);
    t.add(100, 290, 400);
    t.add(100, 280, 800);
    expect(t.pull(800).speed).toBeLessThan(PULL_SLOW * R);
    t.add(100, 230, 830);
    t.add(100, 170, 860);
    const flick = t.pull(860);
    expect(flick.dy).toBe(-130);
    expect(flick.speed).toBeGreaterThan(PULL_FAST * R);
    expect(shotFromPull(flick, ballLeft, R).key).toBe('kill');
    const held = t.pull(1200);
    expect(held.speed).toBe(0);
    expect(shotFromPull(held, ballLeft, R).key).toBe('lob');
  });
});

describe('controls setting', () => {
  test('defaults to simple on touch screens and advanced with a mouse', () => {
    expect(defaultSettings(false, true).controls).toBe('simple');
    expect(defaultSettings(false, false).controls).toBe('advanced');
  });

  test('a stored choice wins, a bad value falls back', () => {
    const fallback = defaultSettings(false, true);
    expect(parseSettings(JSON.stringify({ controls: 'advanced' }), fallback).controls).toBe('advanced');
    expect(parseSettings(JSON.stringify({ controls: 'pro' }), fallback).controls).toBe('simple');
  });
});

describe('tutorial wording for simple controls', () => {
  test('lesson 1 starts with tapping the floor, and no lesson names a key', () => {
    expect(instructionFor(LESSONS[0]!, 'simple').startsWith('點地板跑到綠圈')).toBe(true);
    for (const lesson of LESSONS) expect(instructionFor(lesson, 'simple')).not.toMatch(/按 [A-Z]|Shift|空白鍵|搖桿/);
  });

  test('the shots lesson explains pull speed and length', () => {
    const text = instructionFor(LESSONS[1]!, 'simple');
    expect(text).toContain('拉越快球越快');
    expect(text).toContain('拉越遠球越高');
  });
});
