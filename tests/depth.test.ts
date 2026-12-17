import { describe, expect, it } from 'vitest';
import { hitDetail, ringPoint, ringZones, RING } from '../src/game/feel';
import { COURT_L, COURT_W, SHORT_LINE, SPLIT_TICKS, STAMINA_LOW } from '../src/sim/constants';
import { IN_DIVE, IN_KILL, IN_LUNGE, IN_SWING, IN_VARIANT } from '../src/sim/input';
import { step, timingWindow } from '../src/sim/match';
import { allowedReach, idlePlayer, separatePlayers, splitStep, staminaSpeed } from '../src/sim/player';
import { firstBounceDepth, GOOD_FACTOR, planServe, planShot, SERVE_KINDS, variantFor } from '../src/sim/shots';
import type { MatchState, Player, ShotType, SimEvent } from '../src/sim/types';
import { rallyWith, runToRallyEnd } from './helpers';

type Hit = Extract<SimEvent, { type: 'hit' }>;

function withPlayers(s: MatchState, p0: Partial<Player>, p1: Partial<Player> = {}): MatchState {
  return { ...s, players: [{ ...s.players[0], ...p0 }, { ...s.players[1], ...p1 }] };
}

/** Player 0 standing next to a slowly rising ball that player 1 hit; returns the first hit event of player 0. */
function swingAt(bits: number, p0: Partial<Player> = {}, ball = { x: 3.5, y: 0.9, z: 5.6 }): Hit | undefined {
  let s = withPlayers(
    rallyWith({ p: ball, v: { x: 0, y: 1.5, z: 0 }, lastHitter: 1, needFront: false }),
    { x: 3, z: 6, vx: 0, vz: 0, facing: 0, swingT: -1, prevBits: 0, cooldown: 0, ...p0 },
  );
  for (let i = 0; i < 30; i++) {
    s = step(s, [i === 0 ? bits : bits & ~IN_SWING, 0]);
    const h = s.events.find((e): e is Hit => e.type === 'hit' && e.side === 0);
    if (h) return h;
  }
  return undefined;
}

describe('serves', () => {
  it.each(SERVE_KINDS)('the %s serve from each box is good', (kind) => {
    for (const box of ['R', 'L'] as const) {
      const from = { x: box === 'R' ? 5.1 : 1.3, y: 1.05, z: 5.8 };
      const { v, spin } = planServe(box, from, kind);
      const s = rallyWith({ p: from, v, spin, serve: true, shot: 'serve', serveKind: kind }, box);
      const { end } = runToRallyEnd(s);
      expect(end.reason).not.toBe('serveFault');
    }
  });

  it('the five serves land at clearly different depths or sides', () => {
    const from = { x: 5.1, y: 1.05, z: 5.8 };
    const depths = SERVE_KINDS.map((k) => {
      const { v, spin } = planServe('R', from, k);
      return firstBounceDepth(from, v, spin);
    });
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(1.5);
    for (const d of depths) {
      expect(d).toBeGreaterThan(SHORT_LINE);
      expect(d).toBeLessThan(COURT_L);
    }
  });
});

describe('rally shots at the sweet spot', () => {
  const contact = { x: 2.2, y: 0.8, z: 6.6 };
  it.each(['kill', 'rboast'] as ShotType[])('%s is legal and the opponent must play it', (type) => {
    const { v, spin } = planShot(type, contact, 0);
    const { end } = runToRallyEnd(rallyWith({ p: contact, v, spin, shot: type }));
    expect(end.reason).toBe('double');
    expect(end.winner).toBe(0);
  });
});

describe('timing window', () => {
  const open = { x: COURT_W / 2, y: 0.8, z: 6 };
  it('drops and kills are the tightest, lobs and drives the widest', () => {
    const w = (t: ShotType) => timingWindow(t, open, 100);
    expect(w('kill')).toBeLessThan(w('drop'));
    expect(w('drop')).toBeLessThan(w('boast'));
    expect(w('boast')).toBeLessThan(w('drive'));
    expect(w('drive')).toBeLessThan(w('lob'));
  });

  it('shrinks next to a wall, more in a corner, and with tired legs', () => {
    const base = timingWindow('drive', open, 100);
    const tight = timingWindow('drive', { x: 0.3, y: 0.8, z: 6 }, 100);
    const corner = timingWindow('drive', { x: 0.3, y: 0.8, z: COURT_L - 0.3 }, 100);
    expect(tight).toBeLessThan(base);
    expect(corner).toBeLessThan(tight);
    expect(timingWindow('drive', open, STAMINA_LOW)).toBe(base);
    expect(timingWindow('drive', open, 0)).toBeLessThan(base);
  });

  it('the ring shows the good zone wider than the perfect zone and spans a half circle', () => {
    expect(GOOD_FACTOR).toBeGreaterThan(1);
    expect(ringPoint(-1)).toEqual({ x: RING.cx - RING.r, y: RING.cy });
    expect(ringPoint(0).y).toBeCloseTo(RING.cy - RING.r);
    const z = ringZones(0.3);
    expect(z.perfect).toMatch(/^M .+ A /);
    expect(z.good).not.toBe(z.perfect);
  });
});

describe('variants', () => {
  it('each shot key has its variant; retrieves and serves have none', () => {
    expect(variantFor('drive', false)).toBe('slice');
    expect(variantFor('kill', true)).toBe('smash');
    expect(variantFor('drop', false)).toBe('disguise');
    expect(variantFor('lob', false)).toBe('deception');
    expect(variantFor('retrieve', false)).toBeNull();
    expect(variantFor('serve', false)).toBeNull();
  });

  it('holding the variant key with enough momentum plays it and spends momentum', () => {
    const h = swingAt(IN_SWING | IN_VARIANT, { momentum: 100 });
    expect(h?.variant).toBe('slice');
    expect(h?.denied).toBe(false);
  });

  it('without enough momentum the shot is played plain and marked denied', () => {
    const h = swingAt(IN_SWING | IN_VARIANT, { momentum: 5 });
    expect(h?.variant).toBeNull();
    expect(h?.denied).toBe(true);
    expect(hitDetail(h!)).toContain('氣勢不足');
  });
});

describe('footwork', () => {
  it('a ball a lunge away is only reached with the lunge or dive key', () => {
    const pl = idlePlayer(3, 5, true);
    const ball = { x: 4.3, y: 0.8, z: 5 };
    expect(allowedReach(pl, ball, 0)).toBeNull();
    expect(allowedReach(pl, ball, IN_LUNGE)).toBe('lunge');
    const low = { x: 4.6, y: 0.3, z: 5 };
    expect(allowedReach(pl, low, IN_LUNGE)).toBeNull();
    expect(allowedReach(pl, low, IN_DIVE)).toBe('dive');
  });

  it('a settled player gets a stronger split step than one still moving', () => {
    const settled = { ...idlePlayer(3, 5, true), settle: 24 };
    const moving = { ...idlePlayer(3, 5, true), settle: 0 };
    splitStep(settled);
    splitStep(moving);
    expect(settled.split).toBe(SPLIT_TICKS);
    expect(settled.splitBoost).toBeGreaterThan(1);
    expect(moving.split).toBe(0);
  });

  it('low stamina slows the legs', () => {
    expect(staminaSpeed(100)).toBe(1);
    expect(staminaSpeed(STAMINA_LOW)).toBe(1);
    expect(staminaSpeed(0)).toBeLessThan(0.85);
  });

  it('running into each other slows both hard; brushing past barely slows', () => {
    const a = { ...idlePlayer(3, 5, true), vx: 3 };
    const b = { ...idlePlayer(3.5, 5, true), vx: -3 };
    expect(separatePlayers(a, b)).toBe('hard');
    expect(Math.abs(a.vx)).toBeLessThan(1.5);
    const c = { ...idlePlayer(3, 5, true), vz: 3 };
    const d = { ...idlePlayer(3.5, 5, true), vz: 3 };
    expect(separatePlayers(c, d)).toBe('brush');
    expect(c.vz).toBeGreaterThan(2.5);
  });

  it('pressing the lunge key on the opponent’s turn clears out of the way', () => {
    let s = withPlayers(rallyWith({ p: { x: 3.2, y: 1, z: 3 }, v: { x: 0, y: 0, z: -6 }, lastHitter: 0 }), { x: 3, z: 6, prevBits: 0 });
    s = step(s, [IN_LUNGE, 0]);
    expect(s.events).toContainEqual({ type: 'clear', side: 0 });
    expect(s.players[0].clearT).toBeGreaterThan(0);
  });
});

describe('a ball behind the player', () => {
  it('only a retrieve comes off any shot key', () => {
    const h = swingAt(IN_KILL, { z: 5.2 }, { x: 3.4, y: 0.9, z: 5.75 });
    expect(h?.shot).toBe('retrieve');
  });
});
