import {
  AIR_DRAG, BACK_RESTITUTION, BALL_RADIUS, CEILING, COURT_L, COURT_W, DT, FLOOR_FRICTION,
  FLOOR_RESTITUTION, FRONT_RESTITUTION, GRAVITY, SIDE_RESTITUTION, SUBSTEPS, WALL_FRICTION,
} from './constants';
import type { Vec3 } from './types';

export type Contact =
  | { kind: 'front'; x: number; y: number; speed: number }
  | { kind: 'left' | 'right'; y: number; z: number; speed: number }
  | { kind: 'back'; x: number; y: number; speed: number }
  | { kind: 'floor'; x: number; z: number; speed: number }
  | { kind: 'ceiling' };

export interface BallBody {
  p: Vec3;
  v: Vec3;
}

/** Advances a ball body by one tick in place and returns the contacts that happened, in order. */
export function integrateBall(b: BallBody): Contact[] {
  const contacts: Contact[] = [];
  const h = DT / SUBSTEPS;
  const r = BALL_RADIUS;
  for (let i = 0; i < SUBSTEPS; i++) {
    const drag = 1 - AIR_DRAG * h;
    b.v.x *= drag;
    b.v.z *= drag;
    b.v.y = b.v.y * drag - GRAVITY * h;
    b.p.x += b.v.x * h;
    b.p.y += b.v.y * h;
    b.p.z += b.v.z * h;

    if (b.p.z < r && b.v.z < 0) {
      b.p.z = r + (r - b.p.z);
      contacts.push({ kind: 'front', x: b.p.x, y: b.p.y, speed: -b.v.z });
      b.v.z = -b.v.z * FRONT_RESTITUTION;
      b.v.x *= WALL_FRICTION;
      b.v.y *= WALL_FRICTION;
    } else if (b.p.z > COURT_L - r && b.v.z > 0) {
      b.p.z = COURT_L - r - (b.p.z - (COURT_L - r));
      contacts.push({ kind: 'back', x: b.p.x, y: b.p.y, speed: b.v.z });
      b.v.z = -b.v.z * BACK_RESTITUTION;
      b.v.x *= WALL_FRICTION;
      b.v.y *= WALL_FRICTION;
    }
    if (b.p.x < r && b.v.x < 0) {
      b.p.x = r + (r - b.p.x);
      contacts.push({ kind: 'left', y: b.p.y, z: b.p.z, speed: -b.v.x });
      b.v.x = -b.v.x * SIDE_RESTITUTION;
      b.v.z *= WALL_FRICTION;
      b.v.y *= WALL_FRICTION;
    } else if (b.p.x > COURT_W - r && b.v.x > 0) {
      b.p.x = COURT_W - r - (b.p.x - (COURT_W - r));
      contacts.push({ kind: 'right', y: b.p.y, z: b.p.z, speed: b.v.x });
      b.v.x = -b.v.x * SIDE_RESTITUTION;
      b.v.z *= WALL_FRICTION;
      b.v.y *= WALL_FRICTION;
    }
    if (b.p.y < r && b.v.y < 0) {
      b.p.y = r + (r - b.p.y);
      contacts.push({ kind: 'floor', x: b.p.x, z: b.p.z, speed: -b.v.y });
      b.v.y = -b.v.y * FLOOR_RESTITUTION;
      b.v.x *= FLOOR_FRICTION;
      b.v.z *= FLOOR_FRICTION;
      if (b.v.y < 0.35) b.v.y = 0;
    } else if (b.p.y <= r && b.v.y === 0) {
      b.p.y = r;
      b.v.x *= 0.96;
      b.v.z *= 0.96;
    }
    if (b.p.y > CEILING) contacts.push({ kind: 'ceiling' });
  }
  return contacts;
}

/** Initial velocity that carries a ball from `from` to `to` with horizontal speed `speed` (drag ignored). */
export function solveLaunch(from: Vec3, to: Vec3, speed: number): Vec3 {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  const t = Math.max(dist / speed, 0.05);
  return {
    x: dx / t,
    z: dz / t,
    y: (to.y - from.y + 0.5 * GRAVITY * t * t) / t,
  };
}
