import { describe, expect, it } from 'vitest';
import { flightOf } from '../src/game/aim';
import { pullLabel, shotFromPull } from '../src/game/pull';
import { aiInput, createAi, viewFor } from '../src/sim/ai';
import { BACK_OUT, COURT_L, SHORT_LINE, TIN } from '../src/sim/constants';
import { IN_BACK, IN_LEFT, IN_RIGHT } from '../src/sim/input';
import { createMatch, step } from '../src/sim/match';
import { integrateBall } from '../src/sim/physics';
import { planShot, shotTypeFor } from '../src/sim/shots';
import { rallyWith, runToRallyEnd } from './helpers';

const R = 120;
const pullAt = (deg: number, len = 0.6, speed = 2) => {
  const a = (deg * Math.PI) / 180;
  return { dx: Math.sin(a) * R * len, dy: -Math.cos(a) * R * len, speed: speed * R };
};

describe('back-wall boast', () => {
  it('only plays off the back wall from behind the short line', () => {
    const deep = { x: 3, y: 0.8, z: SHORT_LINE + 0.5 };
    const short = { x: 3, y: 0.8, z: SHORT_LINE - 0.5 };
    expect(shotTypeFor('boast', IN_BACK, deep, 8)).toBe('bwboast');
    expect(shotTypeFor('boast', IN_BACK, short, 8)).toBe('boast');
    expect(shotTypeFor('boast', 0, deep, 8)).toBe('boast');
  });

  for (const z of [6, 7.5, 8.8, 9.3]) {
    for (const x of [0.8, 3.2, 5.6]) {
      for (const lean of [0, IN_LEFT, IN_RIGHT]) {
        it(`from (${x}, ${z}) lean ${lean}: back wall below the out line, then the front wall above the tin, and the rally is won`, () => {
          const from = { x, y: 0.8, z };
          const shot = planShot('bwboast', from, 0, 0, { bits: IN_BACK | lean, quality: 'good', variant: null });
          const body = { p: { ...from }, v: { ...shot.v }, spin: { ...shot.spin }, heat: 0 };
          const kinds: string[] = [];
          let backY = -1;
          let frontY = -1;
          for (let i = 0; i < 400 && !kinds.includes('floor'); i++) {
            for (const c of integrateBall(body)) {
              kinds.push(c.kind);
              if (c.kind === 'back' && backY < 0) backY = c.y;
              if (c.kind === 'front' && frontY < 0) frontY = c.y;
            }
          }
          expect(kinds[0]).toBe('back');
          expect(backY).toBeLessThan(BACK_OUT);
          expect(kinds.indexOf('front')).toBeGreaterThan(0);
          expect(kinds.indexOf('front')).toBeLessThan(kinds.indexOf('floor'));
          expect(frontY).toBeGreaterThan(TIN);
          const s = rallyWith({ p: from, v: shot.v, spin: shot.spin, needFront: true, shot: 'bwboast' });
          expect(runToRallyEnd(s).end.winner).toBe(0);
        });
      }
    }
  }

  it('preview arc bends at the back wall and at the front wall', () => {
    const from = { x: 3.2, y: 0.8, z: 8 };
    const shot = planShot('bwboast', from, 0, 0, { bits: IN_BACK, quality: 'good', variant: null });
    const f = flightOf(from, shot.v, shot.spin, 0);
    expect(f).not.toBeNull();
    expect(f!.arc.some((p) => p.z === COURT_L)).toBe(true);
    expect(f!.arc.some((p) => p.z === 0)).toBe(true);
  });
});

describe('pull toward the player', () => {
  it('a straight-down pull is a back-wall boast with no lean', () => {
    const s = shotFromPull(pullAt(180), 3.2, R);
    expect(s.key).toBe('boast');
    expect(s.back).toBe(true);
    expect(s.bits & IN_BACK).toBe(IN_BACK);
    expect(s.bits & (IN_LEFT | IN_RIGHT)).toBe(0);
    expect(pullLabel(s)).toMatch(/^後牆球/);
  });

  it('leaning the down pull left or right picks the front-wall side', () => {
    expect(shotFromPull(pullAt(155), 3.2, R).bits & IN_RIGHT).toBe(IN_RIGHT);
    expect(shotFromPull(pullAt(-155), 3.2, R).bits & IN_LEFT).toBe(IN_LEFT);
  });

  it('sideways pulls still play side-wall boasts', () => {
    const s = shotFromPull(pullAt(-90), 1, R);
    expect(s.key).toBe('boast');
    expect(s.back).toBe(false);
  });
});

describe('AI wall play', () => {
  it('plays side-wall and back-wall boasts across two long self-play matches', () => {
    const seen = new Set<string>();
    for (const seed of [7, 11]) {
      let s = createMatch({ mode: 'match', bestOf: 3, seed });
      const ais = [createAi(3, 'hard'), createAi(9, 'normal')];
      for (let t = 0; t < 60 * 60 * 12 && s.phase !== 'matchover'; t++) {
        s = step(s, [aiInput(viewFor(s, 0), 0, ais[0]), aiInput(viewFor(s, 1), 1, ais[1])]);
        for (const e of s.events) if (e.type === 'hit') seen.add(e.shot);
      }
    }
    expect(seen.has('boast')).toBe(true);
    expect(seen.has('bwboast')).toBe(true);
  });
});
