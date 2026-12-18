import * as THREE from 'three';
import { predictIntercept, viewFor } from '../sim/ai';
import { REACH } from '../sim/constants';
import { canHit } from '../sim/match';
import { staminaMaxOf } from '../sim/stamina';
import type { MatchState, Side, SimEvent, Vec3 } from '../sim/types';
import { predictLanding } from '../game/feel';
import type { AimPreview } from '../game/aim';

const AIM_COLOR = 0x40e0ff;
const MINE_COLOR = 0x40e0ff;
const THEIRS_COLOR = 0xffb347;
/** Radius drawn when a hit carries no spread (serves before the accuracy model, old replays). */
const DEFAULT_RADIUS = 0.2;
const BAR_H = 0.55;
const BAR_W = 0.07;
/** Stand-spot arrow sits this share of reach short of the ball, on the player's side. */
const STAND_SHORT = 0.55;

export interface Circle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly side: Side;
}

/** What the guides currently show, for tests. */
export interface GuideState {
  readonly aim: { readonly x: number; readonly z: number; readonly r: number } | null;
  readonly wall: boolean;
  readonly arc: number;
  readonly incoming: Circle | null;
  readonly stand: { readonly x: number; readonly z: number } | null;
  readonly stamina: number;
}

function basic(color: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

/** Flat disk + rim lying on the floor, unit radius, scaled to the circle radius. */
function floorCircle(color: number): THREE.Group {
  const g = new THREE.Group();
  const disk = new THREE.Mesh(new THREE.CircleGeometry(1, 40), basic(color, 0.22));
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), basic(color, 0.85));
  disk.rotation.x = -Math.PI / 2;
  rim.rotation.x = -Math.PI / 2;
  disk.renderOrder = 3;
  rim.renderOrder = 3;
  g.add(disk, rim);
  g.visible = false;
  return g;
}

/**
 * Court guides that read the sim and never change it: the pulled shot's flight (front-wall point, arc, landing circle),
 * the landing circle of the last hit, a floor arrow at the spot to stand while the ball comes to the viewer,
 * and a stamina bar at the viewer's feet.
 */
export class CourtGuides {
  readonly root = new THREE.Group();
  private readonly aim = floorCircle(AIM_COLOR);
  private readonly wall: THREE.Mesh;
  private readonly arcMat = basic(0xffffff, 0.45);
  private arc: THREE.Mesh | null = null;
  private readonly incoming = floorCircle(THEIRS_COLOR);
  private readonly stand: THREE.Mesh;
  private readonly barBack: THREE.Mesh;
  private readonly barFill: THREE.Mesh;
  private aimState: GuideState['aim'] = null;
  private arcPoints = 0;
  private circle: Circle | null = null;
  private standSpot: GuideState['stand'] = null;
  private staminaShare = 1;
  private time = 0;
  reduceMotion = false;

  constructor() {
    this.wall = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.15, 28), basic(AIM_COLOR, 0.95));
    this.wall.visible = false;
    this.wall.renderOrder = 4;

    const tri = new THREE.Shape();
    tri.moveTo(0, 0.22);
    tri.lineTo(0.2, -0.16);
    tri.lineTo(-0.2, -0.16);
    tri.closePath();
    this.stand = new THREE.Mesh(new THREE.ShapeGeometry(tri), basic(0xffffff, 0.92));
    this.stand.rotation.x = -Math.PI / 2;
    this.stand.visible = false;
    this.stand.renderOrder = 4;

    this.barBack = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W, BAR_H), basic(0x0b1220, 0.55));
    const fill = new THREE.PlaneGeometry(BAR_W * 0.7, BAR_H * 0.94);
    fill.translate(0, (BAR_H * 0.94) / 2, 0);
    this.barFill = new THREE.Mesh(fill, basic(0x3fa9ff, 0.95));
    this.barBack.renderOrder = 5;
    this.barFill.renderOrder = 6;

    this.root.add(this.aim, this.wall, this.incoming, this.stand, this.barBack, this.barFill);
  }

  /** The pulled shot's predicted flight; null hides it. */
  setAim(p: AimPreview | null): void {
    this.aimState = p && { x: p.x, z: p.z, r: p.radius };
    this.aim.visible = p !== null;
    if (p) {
      const r = Math.max(p.radius, 0.08);
      this.aim.position.set(p.x, 0.022, p.z);
      this.aim.scale.set(r, 1, r);
    }
    this.wall.visible = p?.wall != null;
    if (p?.wall) this.wall.position.set(p.wall.x, p.wall.y, 0.03);
    this.setArc(p?.arc ?? null);
  }

  private setArc(points: readonly Vec3[] | null): void {
    if (this.arc) {
      this.root.remove(this.arc);
      this.arc.geometry.dispose();
      this.arc = null;
    }
    this.arcPoints = 0;
    if (!points || points.length < 2) return;
    const path = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      path.add(new THREE.LineCurve3(new THREE.Vector3(a.x, a.y, a.z), new THREE.Vector3(b.x, b.y, b.z)));
    }
    this.arc = new THREE.Mesh(new THREE.TubeGeometry(path, Math.min(128, points.length * 3), 0.018, 6, false), this.arcMat);
    this.arc.renderOrder = 3;
    this.arcPoints = points.length;
    this.root.add(this.arc);
  }

  update(curr: MatchState, viewer: Side, feet: { x: number; z: number }, events: readonly SimEvent[], dt: number): void {
    this.time += dt;
    this.updateCircle(curr, viewer, events);
    this.updateStand(curr, viewer);
    const me = curr.players[viewer];
    this.staminaShare = Math.max(0, Math.min(1, me.stamina / staminaMaxOf(me.style)));
    const show = me.active && (curr.phase === 'rally' || curr.phase === 'serve');
    this.barBack.visible = show;
    this.barFill.visible = show;
    this.barBack.position.set(feet.x + 0.42, BAR_H / 2 + 0.02, feet.z);
    this.barFill.position.set(feet.x + 0.42, 0.02 + BAR_H * 0.03, feet.z + 0.001);
    this.barFill.scale.set(1, Math.max(0.001, this.staminaShare), 1);
    (this.barFill.material as THREE.MeshBasicMaterial).color.setHex(this.staminaShare < 0.3 ? 0xff6b5a : 0x3fa9ff);
  }

  /** On each hit the circle moves to the shot's true aim (the ball's coming bounce minus its scatter), sized by its spread. */
  private updateCircle(curr: MatchState, viewer: Side, events: readonly SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'hit') {
        const land = predictLanding(curr.ball);
        this.circle = land && {
          x: land.x - (e.scatter?.dx ?? 0),
          z: land.z - (e.scatter?.dz ?? 0),
          r: e.spread ?? DEFAULT_RADIUS,
          side: e.side,
        };
      } else if (e.type === 'floor' || e.type === 'rallyEnd') this.circle = null;
    }
    if (curr.phase !== 'rally') this.circle = null;
    const c = this.circle;
    this.incoming.visible = c !== null;
    if (!c) return;
    const color = c.side === viewer ? MINE_COLOR : THEIRS_COLOR;
    this.incoming.children.forEach((m) => ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(color));
    this.incoming.position.set(c.x, 0.016, c.z);
    this.incoming.scale.set(c.r, 1, c.r);
  }

  /** While the viewer must play the ball next, the arrow marks where to stand for the first playable point. */
  private updateStand(curr: MatchState, viewer: Side): void {
    const me = curr.players[viewer];
    const coming = curr.phase === 'rally' && me.active && me.swingT < 0 && canHit(curr, viewer) && curr.ball.lastHitter !== viewer;
    const at = coming ? predictIntercept(viewFor(curr, viewer), me) : null;
    if (!at) {
      this.standSpot = null;
      this.stand.visible = false;
      return;
    }
    const dx = me.x - at.ball.x;
    const dz = me.z - at.ball.z;
    const d = Math.hypot(dx, dz);
    const back = Math.min(d, REACH * STAND_SHORT);
    const x = d > 1e-6 ? at.ball.x + (dx / d) * back : at.ball.x;
    const z = d > 1e-6 ? at.ball.z + (dz / d) * back : at.ball.z;
    this.standSpot = { x, z };
    this.stand.visible = true;
    const bob = this.reduceMotion ? 0 : Math.sin(this.time * 7) * 0.04;
    this.stand.position.set(x, 0.03, z + bob);
  }

  get state(): GuideState {
    return {
      aim: this.aimState, wall: this.wall.visible, arc: this.arcPoints, incoming: this.circle, stand: this.standSpot, stamina: this.staminaShare,
    };
  }

  dispose(): void {
    this.setArc(null);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
