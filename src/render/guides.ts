import * as THREE from 'three';
import { predictIntercept, viewFor } from '../sim/ai';
import { REACH } from '../sim/constants';
import { canHit } from '../sim/match';
import { staminaMaxOf } from '../sim/stamina';
import type { MatchState, Side, SimEvent, Vec3 } from '../sim/types';
import { timingOf, TIMING_TEXT, type Timing } from '../game/feel';
import { strikePreview, TIN_RINGS, TIN_SECTORS, type AimPreview } from '../game/aim';

/** Colours of one side's shot guide: wall point and circle (`mark`), flight arc (`arc`). */
interface Palette {
  readonly mark: number;
  readonly arc: number;
}
const MINE: Palette = { mark: 0x40e0ff, arc: 0xffffff };
const THEIRS: Palette = { mark: 0xff6a13, arc: 0xff6a13 };
const TIN_COLOR = 0xff3b3b;
/** Same shot as far as the guides care: its number in the rally, striker and strike. */
function shotKeyOf(s: MatchState): string {
  const b = s.ball;
  const st = b.strike;
  const how = st ? `${st.contact.x},${st.contact.y},${st.contact.z},${st.bits},${st.scatter.dx},${st.scatter.dz}` : b.serveKind;
  return `${s.shotsThisRally}:${b.lastHitter}:${b.shot}:${how}`;
}

/** Smallest circle drawn, so a near-perfect shot still shows a ring. */
const MIN_RADIUS = 0.08;
const BAR_H = 0.55;
const BAR_W = 0.07;
/** Stand-spot arrow sits this share of reach short of the ball, on the player's side. */
const STAND_SHORT = 0.55;
/** Seconds the timing word stays beside the viewer after their hit. */
const TIMING_SHOW = 0.9;
const TIMING_COLOR: Record<Timing, string> = { perfect: '#ffd84a', early: '#7fd6ff', late: '#ff9a6b' };

export interface Circle {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly side: Side;
}

/** What the guides currently show, for tests. */
export interface GuideState {
  readonly aim: { readonly x: number; readonly z: number; readonly r: number } | null;
  /** Cells of the pulled shot's circle drawn red because a landing there hits the tin. */
  readonly tin: number;
  readonly wall: boolean;
  readonly arc: number;
  /** Landing circle of the last shot in play, coloured by its striker. */
  readonly incoming: Circle | null;
  /** The last shot's own wall point, arc samples and tin cells, drawn with the same parts as `aim`. */
  readonly shot: {
    readonly wall: boolean;
    readonly arc: number;
    readonly tin: number;
    readonly serve: boolean;
    /** Wall point and circle colour as `#rrggbb`. */
    readonly mark: string;
    /** Arc colour as `#rrggbb`. */
    readonly arcColor: string;
  } | null;
  readonly stand: { readonly x: number; readonly z: number } | null;
  readonly stamina: number;
  /** Timing word shown beside the viewer after their last hit, null when hidden. */
  readonly timing: Timing | null;
}

function basic(color: number, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
}

/** Landing circle split into the preview's tin cells, unit radius, plus a rim; sector angles run from +x toward +z. */
function cellCircle(color: number): { group: THREE.Group; cells: THREE.Mesh[]; rim: THREE.Mesh } {
  const group = new THREE.Group();
  const cells: THREE.Mesh[] = [];
  const step = (Math.PI * 2) / TIN_SECTORS;
  for (let ring = 0; ring < TIN_RINGS; ring++) {
    for (let k = 0; k < TIN_SECTORS; k++) {
      const geo = new THREE.RingGeometry(ring / TIN_RINGS, (ring + 1) / TIN_RINGS, 3, 1, k * step, step);
      const cell = new THREE.Mesh(geo, basic(color, 0.22));
      cell.renderOrder = 3;
      cells.push(cell);
    }
  }
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 40), basic(color, 0.85));
  rim.renderOrder = 3;
  group.add(...cells, rim);
  group.rotation.x = Math.PI / 2;
  group.visible = false;
  return { group, cells, rim };
}

/** One shot's flight drawn on the court: front-wall point, arc, and a landing circle whose tin cells turn red. */
class ShotGuide {
  readonly root = new THREE.Group();
  private readonly circle: ReturnType<typeof cellCircle>;
  private readonly wall: THREE.Mesh;
  private readonly arcMat: THREE.MeshBasicMaterial;
  private arc: THREE.Mesh | null = null;
  private palette: Palette;
  private lastTin: readonly boolean[] = [];
  tinCount = 0;
  arcPoints = 0;

  constructor(palette: Palette) {
    this.palette = palette;
    this.arcMat = basic(palette.arc, 0.45);
    this.circle = cellCircle(palette.mark);
    this.wall = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.15, 28), basic(palette.mark, 0.95));
    this.wall.visible = false;
    this.wall.renderOrder = 4;
    this.root.add(this.circle.group, this.wall);
  }

  get wallShown(): boolean {
    return this.wall.visible;
  }

  get colors(): { readonly mark: string; readonly arcColor: string } {
    return { mark: `#${this.palette.mark.toString(16).padStart(6, '0')}`, arcColor: `#${this.arcMat.color.getHexString()}` };
  }

  /** Recolours the guide; tin cells stay red. */
  setPalette(palette: Palette): void {
    if (palette === this.palette) return;
    this.palette = palette;
    (this.wall.material as THREE.MeshBasicMaterial).color.setHex(palette.mark);
    this.arcMat.color.setHex(palette.arc);
    this.paintTin(this.lastTin);
  }

  /** Shows `p`, or hides everything when null. */
  show(p: AimPreview | null): void {
    this.circle.group.visible = p !== null;
    if (p) {
      const r = Math.max(p.radius, MIN_RADIUS);
      this.circle.group.position.set(p.x, 0.022, p.z);
      this.circle.group.scale.set(r, r, 1);
    }
    this.paintTin(p?.tin ?? []);
    this.wall.visible = p?.wall != null;
    if (p?.wall) this.wall.position.set(p.wall.x, p.wall.y, 0.03);
    this.setArc(p?.arc ?? null);
  }

  /** Tin cells red and more opaque, the rest the guide colour. */
  private paintTin(tin: readonly boolean[]): void {
    this.lastTin = tin;
    this.tinCount = 0;
    this.circle.cells.forEach((cell, i) => {
      const red = tin[i] === true;
      if (red) this.tinCount += 1;
      const m = cell.material as THREE.MeshBasicMaterial;
      m.color.setHex(red ? TIN_COLOR : this.palette.mark);
      m.opacity = red ? 0.5 : 0.22;
    });
    const allTin = this.tinCount === tin.length && tin.length > 0;
    (this.circle.rim.material as THREE.MeshBasicMaterial).color.setHex(allTin ? TIN_COLOR : this.palette.mark);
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

  dispose(): void {
    this.setArc(null);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.arcMat.dispose();
  }
}

/**
 * Court guides that read the sim and never change it: the pulled shot's flight (front-wall point, arc, landing circle),
 * the last shot's flight drawn the same way in its striker's colour until the rally moves on, a floor arrow at the spot
 * to stand while the ball comes to the viewer, and a stamina bar at the viewer's feet.
 */
export class CourtGuides {
  readonly root = new THREE.Group();
  private readonly aim = new ShotGuide(MINE);
  private readonly shot = new ShotGuide(THEIRS);
  /** Identifies the shot `shot` shows, so it is rebuilt only when a new shot is struck. */
  private shotKey: string | null = null;
  private readonly stand: THREE.Mesh;
  private readonly barBack: THREE.Mesh;
  private readonly barFill: THREE.Mesh;
  private aimState: GuideState['aim'] = null;
  private circle: Circle | null = null;
  private shotServe = false;
  private standSpot: GuideState['stand'] = null;
  private staminaShare = 1;
  private time = 0;
  private readonly label: TimingLabel;
  reduceMotion = false;

  constructor() {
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

    this.label = new TimingLabel();
    this.root.add(this.label.sprite, this.shot.root, this.aim.root, this.stand, this.barBack, this.barFill);
  }

  /** The pulled shot's predicted flight; null hides it. */
  setAim(p: AimPreview | null): void {
    this.aimState = p && { x: p.x, z: p.z, r: p.radius };
    this.aim.show(p);
  }

  update(curr: MatchState, viewer: Side, feet: { x: number; z: number }, events: readonly SimEvent[], dt: number): void {
    this.time += dt;
    this.updateCircle(curr, viewer);
    this.updateStand(curr, viewer);
    for (const e of events) {
      if (e.type === 'hit' && e.side === viewer && e.shot !== 'serve') this.label.show(timingOf(e.offset, e.window));
    }
    this.label.update(feet, dt);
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

  /**
   * On each new shot the guide rebuilds that shot's flight from the ball's strike record, which every client holds the
   * same, and keeps it until the rally ends or the next shot replaces it.
   */
  private updateCircle(curr: MatchState, viewer: Side): void {
    const striker = curr.ball.lastHitter;
    const key = curr.phase === 'rally' && striker !== -1 ? shotKeyOf(curr) : null;
    if (key === this.shotKey) return;
    this.shotKey = key;
    const p = key !== null && striker !== -1 ? strikePreview(curr.ball) : null;
    this.circle = p && striker !== -1 ? { x: p.x, z: p.z, r: p.radius, side: striker } : null;
    this.shotServe = curr.ball.serve;
    this.shot.setPalette(striker === viewer ? MINE : THEIRS);
    this.shot.show(p);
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
      aim: this.aimState,
      tin: this.aim.tinCount,
      wall: this.aim.wallShown,
      arc: this.aim.arcPoints,
      incoming: this.circle,
      shot: this.circle && { wall: this.shot.wallShown, arc: this.shot.arcPoints, tin: this.shot.tinCount, serve: this.shotServe, ...this.shot.colors },
      stand: this.standSpot,
      stamina: this.staminaShare,
      timing: this.label.shown,
    };
  }

  dispose(): void {
    this.root.remove(this.aim.root, this.shot.root);
    this.aim.dispose();
    this.shot.dispose();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.label.dispose();
  }
}

/** 「完美／太早／太晚」 drawn on a sprite above the viewer's head for a moment after their hit. */
class TimingLabel {
  readonly sprite: THREE.Sprite;
  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private left = 0;
  shown: Timing | null = null;

  constructor() {
    this.canvas.width = 512;
    this.canvas.height = 192;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false }));
    this.sprite.scale.set(2, 0.75, 1);
    this.sprite.renderOrder = 9;
    this.sprite.visible = false;
  }

  show(t: Timing): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.font = '900 120px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 22;
    g.strokeStyle = 'rgba(8, 14, 28, 0.9)';
    g.strokeText(TIMING_TEXT[t], 256, 100);
    g.fillStyle = TIMING_COLOR[t];
    g.fillText(TIMING_TEXT[t], 256, 100);
    this.texture.needsUpdate = true;
    this.shown = t;
    this.left = TIMING_SHOW;
    this.sprite.visible = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.sprite.material.dispose();
  }

  update(feet: { x: number; z: number }, dt: number): void {
    if (!this.shown) return;
    this.left -= dt;
    if (this.left <= 0) {
      this.shown = null;
      this.sprite.visible = false;
      return;
    }
    const rise = (1 - this.left / TIMING_SHOW) * 0.25;
    this.sprite.position.set(feet.x, 2.25 + rise, feet.z);
    (this.sprite.material as THREE.SpriteMaterial).opacity = Math.min(1, this.left / 0.25);
  }
}
