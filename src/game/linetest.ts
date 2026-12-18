import { COURT_L, COURT_W } from '../sim/constants';
import { outHeight, wallCall, type LineCall, type Wall } from '../sim/court';
import { integrateBall, type Contact } from '../sim/physics';
import type { Ball, MatchState, Vec3 } from '../sim/types';

/** A staged ball for checking line calls: `touch` grazes the out line, `miss` passes 3 cm under it. */
export type LineTarget = 'left' | 'left-miss' | 'right' | 'right-miss' | 'front' | 'back';

export interface LineTest {
  readonly state: MatchState;
  readonly wall: Wall;
  /** Height of the ball centre when it reaches the wall. */
  readonly contactY: number;
  readonly expected: LineCall;
}

interface Plan {
  wall: Wall;
  from: Vec3;
  v: Vec3;
  /** Distance from the front wall where the ball reaches a side wall. */
  z: number;
  miss: boolean;
}

const MISS_GAP = 0.03;

function plan(target: LineTarget): Plan {
  const miss = target.endsWith('-miss');
  switch (target) {
    case 'left':
    case 'left-miss':
      return { wall: 'left', from: { x: 2.4, y: 0, z: 5 }, v: { x: -9, y: 1.5, z: 0 }, z: 5, miss };
    case 'right':
    case 'right-miss':
      return { wall: 'right', from: { x: COURT_W - 2.4, y: 0, z: 3 }, v: { x: 9, y: 1.5, z: 0 }, z: 3, miss };
    case 'front':
      return { wall: 'front', from: { x: 2.2, y: 0, z: 3 }, v: { x: 0, y: 2, z: -10 }, z: 0, miss };
    case 'back':
      return { wall: 'back', from: { x: 4.2, y: 0, z: COURT_L - 3 }, v: { x: 0, y: 1.5, z: 9 }, z: COURT_L, miss };
  }
}

function firstContact(p: Vec3, v: Vec3): Contact {
  const body = { p: { ...p }, v: { ...v } };
  for (let i = 0; i < 600; i++) {
    const c = integrateBall(body)[0];
    if (c) return c;
  }
  throw new Error('staged ball never reached a wall');
}

/** Ball centre height at which a ball touching `wall` at `z` just reaches the out line. */
function touchHeight(wall: Wall, z: number): number {
  let lo = 0;
  let hi = outHeight(wall, z);
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (wallCall(wall, mid, z) === 'out') hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * Puts `base` mid-rally with one ball flying at `target`'s out line, players parked at the back.
 * Gravity and drag do not depend on height, so one correction of the start height lands the contact exactly.
 */
export function stageLineTest(base: MatchState, target: LineTarget): LineTest {
  const p = plan(target);
  const want = touchHeight(p.wall, p.z) + (p.miss ? -MISS_GAP : 0.002);
  const probe = { ...p.from, y: 2 };
  const first = firstContact(probe, p.v);
  if (first.kind === 'floor' || first.kind === 'ceiling') throw new Error('staged ball hit the floor or ceiling first');
  const from = { ...probe, y: probe.y + (want - first.y) };
  const hit = firstContact(from, p.v);
  const y = 'y' in hit ? hit.y : want;
  const ball: Ball = {
    p: from,
    v: { ...p.v },
    lastHitter: 0,
    needFront: p.wall === 'front',
    floorBounces: 0,
    serve: false,
    sideBeforeFront: false,
    shot: 'drive',
    spin: { top: 0, side: 0 },
    heat: 0,
    variant: null,
    loose: false,
    serveKind: null,
    strike: null,
  };
  const state: MatchState = {
    ...base,
    phase: 'rally',
    phaseT: 0,
    events: [],
    ball,
    players: [
      { ...base.players[0], x: 0.6, z: COURT_L - 0.5, vx: 0, vz: 0 },
      { ...base.players[1], x: COURT_W - 0.6, z: COURT_L - 0.5, vx: 0, vz: 0 },
    ],
  };
  return { state, wall: p.wall, contactY: y, expected: wallCall(p.wall, y, p.z) };
}

export const LINE_TARGETS: readonly LineTarget[] = ['left', 'left-miss', 'right', 'right-miss', 'front', 'back'];
