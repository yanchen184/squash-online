import {
  AIR_DRAG, BACK_RESTITUTION, BALL_RADIUS, CEILING, COURT_L, COURT_W, DT, FLOOR_FRICTION,
  FLOOR_RESTITUTION, FRONT_RESTITUTION, GRAVITY, HEAT_BOUNCE, MAGNUS, SIDE_RESTITUTION, SPIN_DECAY, SPIN_FLOOR,
  SPIN_WALL, SUBSTEPS, WALL_FRICTION,
} from './constants';
import type { Spin, Vec3 } from './types';

export type Contact =
  | { kind: 'front'; x: number; y: number; speed: number }
  | { kind: 'left' | 'right'; y: number; z: number; speed: number }
  | { kind: 'back'; x: number; y: number; speed: number }
  | { kind: 'floor'; x: number; z: number; speed: number }
  | { kind: 'ceiling' };

export interface BallBody {
  p: Vec3;
  v: Vec3;
  spin?: Spin;
  heat?: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Advances a ball body by one tick in place and returns the contacts that happened, in order.
 * Spin bends the flight (Magnus), changes the speed along the surface on every contact and decays by SPIN_DECAY per contact.
 * Heat adds HEAT_BOUNCE × heat to every restitution.
 */
export function integrateBall(b: BallBody): Contact[] {
  const contacts: Contact[] = [];
  const h = DT / SUBSTEPS;
  const r = BALL_RADIUS;
  const spin = b.spin ?? { top: 0, side: 0 };
  const bonus = HEAT_BOUNCE * (b.heat ?? 0);
  const decay = (): void => {
    spin.top *= SPIN_DECAY;
    spin.side *= SPIN_DECAY;
  };
  for (let i = 0; i < SUBSTEPS; i++) {
    const drag = 1 - AIR_DRAG * h;
    const speed = Math.sqrt(b.v.x * b.v.x + b.v.y * b.v.y + b.v.z * b.v.z);
    const magnus = MAGNUS * (speed / 10) * h;
    b.v.x = b.v.x * drag + spin.side * magnus;
    b.v.z *= drag;
    b.v.y = b.v.y * drag - GRAVITY * h - spin.top * magnus;
    b.p.x += b.v.x * h;
    b.p.y += b.v.y * h;
    b.p.z += b.v.z * h;

    if (b.p.z < r && b.v.z < 0) {
      b.p.z = r + (r - b.p.z);
      contacts.push({ kind: 'front', x: b.p.x, y: b.p.y, speed: -b.v.z });
      b.v.z = -b.v.z * (FRONT_RESTITUTION + bonus);
      b.v.x = b.v.x * WALL_FRICTION + spin.side * SPIN_WALL;
      b.v.y = b.v.y * WALL_FRICTION - spin.top * SPIN_WALL * 0.5;
      decay();
    } else if (b.p.z > COURT_L - r && b.v.z > 0) {
      b.p.z = COURT_L - r - (b.p.z - (COURT_L - r));
      contacts.push({ kind: 'back', x: b.p.x, y: b.p.y, speed: b.v.z });
      b.v.z = -b.v.z * (BACK_RESTITUTION + bonus);
      b.v.x = b.v.x * WALL_FRICTION - spin.side * SPIN_WALL;
      b.v.y *= WALL_FRICTION;
      decay();
    }
    if (b.p.x < r && b.v.x < 0) {
      b.p.x = r + (r - b.p.x);
      contacts.push({ kind: 'left', y: b.p.y, z: b.p.z, speed: -b.v.x });
      b.v.x = -b.v.x * (SIDE_RESTITUTION + bonus);
      b.v.z = b.v.z * WALL_FRICTION - spin.side * SPIN_WALL * Math.sign(b.v.z);
      b.v.y *= WALL_FRICTION;
      decay();
    } else if (b.p.x > COURT_W - r && b.v.x > 0) {
      b.p.x = COURT_W - r - (b.p.x - (COURT_W - r));
      contacts.push({ kind: 'right', y: b.p.y, z: b.p.z, speed: b.v.x });
      b.v.x = -b.v.x * (SIDE_RESTITUTION + bonus);
      b.v.z = b.v.z * WALL_FRICTION + spin.side * SPIN_WALL * Math.sign(b.v.z);
      b.v.y *= WALL_FRICTION;
      decay();
    }
    if (b.p.y < r && b.v.y < 0) {
      b.p.y = r + (r - b.p.y);
      contacts.push({ kind: 'floor', x: b.p.x, z: b.p.z, speed: -b.v.y });
      b.v.y = -b.v.y * (FLOOR_RESTITUTION + bonus);
      const grip = clamp(FLOOR_FRICTION + SPIN_FLOOR * spin.top, 0.4, 1.1);
      b.v.x = b.v.x * grip + spin.side * SPIN_WALL * 0.5;
      b.v.z *= grip;
      if (b.v.y < 0.35) b.v.y = 0;
      decay();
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
