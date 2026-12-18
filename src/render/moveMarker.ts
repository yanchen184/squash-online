import * as THREE from 'three';

/** Lime, apart from the cyan of the player's own landing circle and the orange of the opponent's. */
const TOP_COLOR = 0xa6ff4d;
const SIDE_COLOR = 0x4f9a1c;
const SHADOW_OPACITY = 0.38;
/** Seconds the arrows take to close in from OUT_R to REST_R when a spot is tapped. */
export const MARKER_IN = 0.2;
/** Seconds the marker takes to fade once the player arrives. */
export const MARKER_OUT = 0.24;
/** Distance (m) of each arrow tip from the spot: where the intro starts, where it rests, where the fade ends. */
const OUT_R = 0.8;
const REST_R = 0.34;
const GONE_R = 0.2;
const DEPTH = 0.08;
const SHADOW_OFFSET = 0.05;
const FLOOR_Y = 0.012;

export interface MarkerPose {
  /** Arrow tip distance from the spot (m). */
  r: number;
  opacity: number;
}

function easeOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

/**
 * Pose of the marker `age` seconds after the tap; `fade` is seconds since arrival (null while still running).
 * With reduced motion the arrows stay at rest and only the opacity changes.
 */
export function markerPose(age: number, fade: number | null, reduceMotion: boolean): MarkerPose {
  const inT = easeOut(age / MARKER_IN);
  let r = reduceMotion ? REST_R : OUT_R + (REST_R - OUT_R) * inT;
  let opacity = inT;
  if (fade !== null) {
    const outT = easeOut(fade / MARKER_OUT);
    if (!reduceMotion) r += (GONE_R - r) * outT;
    opacity *= 1 - outT;
  }
  return { r, opacity };
}

/** Arrow lying in the XY plane, tip at the origin, pointing toward -x. */
function arrowShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.2, 0.17);
  s.lineTo(0.2, 0.07);
  s.lineTo(0.38, 0.07);
  s.lineTo(0.38, -0.07);
  s.lineTo(0.2, -0.07);
  s.lineTo(0.2, -0.17);
  s.closePath();
  return s;
}

/**
 * Tap-to-move marker: four thick arrows lying on the floor around the spot, pointing in. They close in when a spot
 * is tapped and fade when the player gets there; a new spot replaces the old one at once.
 */
export class MoveMarker {
  readonly root = new THREE.Group();
  private readonly arms: THREE.Group[] = [];
  private readonly topMat = new THREE.MeshLambertMaterial({ color: TOP_COLOR, emissive: TOP_COLOR, emissiveIntensity: 0.35, transparent: true });
  private readonly sideMat = new THREE.MeshLambertMaterial({ color: SIDE_COLOR, transparent: true });
  private readonly shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false });
  private readonly geo = new THREE.ExtrudeGeometry(arrowShape(), { depth: DEPTH, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 });
  private readonly shadowGeo = new THREE.ShapeGeometry(arrowShape());
  private age = 0;
  private fade: number | null = null;
  reduceMotion = false;

  constructor() {
    this.root.name = 'move-marker';
    this.root.visible = false;
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group();
      arm.rotation.y = (k * Math.PI) / 2;
      const top = new THREE.Mesh(this.geo, [this.topMat, this.sideMat]);
      top.rotation.x = -Math.PI / 2;
      top.position.y = FLOOR_Y;
      top.renderOrder = 3;
      const shadow = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(SHADOW_OFFSET, 0.006, SHADOW_OFFSET);
      shadow.renderOrder = 2;
      arm.add(shadow, top);
      this.arms.push(arm);
      this.root.add(arm);
    }
  }

  /** Shows the marker at a new spot, restarting the intro; null starts the fade-out. */
  set(spot: { x: number; z: number } | null): void {
    if (spot) {
      this.root.position.set(spot.x, 0, spot.z);
      this.root.visible = true;
      this.age = 0;
      this.fade = null;
    } else if (this.root.visible && this.fade === null) {
      this.fade = 0;
    }
    this.apply();
  }

  /** What the marker shows now, for tests. */
  get state(): { visible: boolean; fading: boolean; x: number; z: number } & MarkerPose {
    const pose = markerPose(this.age, this.fade, this.reduceMotion);
    return { visible: this.root.visible, fading: this.fade !== null, x: this.root.position.x, z: this.root.position.z, ...pose };
  }

  update(dt: number): void {
    if (!this.root.visible) return;
    this.age += dt;
    if (this.fade !== null) {
      this.fade += dt;
      if (this.fade >= MARKER_OUT) {
        this.root.visible = false;
        this.fade = null;
        return;
      }
    }
    this.apply();
  }

  private apply(): void {
    const { r, opacity } = markerPose(this.age, this.fade, this.reduceMotion);
    for (const arm of this.arms) for (const m of arm.children) m.position.x = r + (m.renderOrder === 2 ? SHADOW_OFFSET : 0);
    this.topMat.opacity = opacity;
    this.sideMat.opacity = opacity;
    this.shadowMat.opacity = opacity * SHADOW_OPACITY;
  }

  dispose(): void {
    this.geo.dispose();
    this.shadowGeo.dispose();
    this.topMat.dispose();
    this.sideMat.dispose();
    this.shadowMat.dispose();
  }
}
