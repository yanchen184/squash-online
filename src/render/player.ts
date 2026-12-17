import * as THREE from 'three';
import { SWING_SWEET, SWING_TICKS } from '../sim/constants';

/** Geometric player: tapered torso, round head, box legs and a racket on a shoulder pivot. */
export class PlayerModel {
  readonly root = new THREE.Group();
  private readonly shirt: THREE.MeshLambertMaterial;
  private readonly pivot = new THREE.Group();
  private readonly legs: THREE.Mesh[] = [];
  private stride = 0;

  constructor(shirtColor: number) {
    this.shirt = new THREE.MeshLambertMaterial({ color: shirtColor, flatShading: true });
    const skin = new THREE.MeshLambertMaterial({ color: 0xe0b48f, flatShading: true });
    const dark = new THREE.MeshLambertMaterial({ color: 0x1f2430, flatShading: true });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.62, 7), this.shirt);
    torso.position.y = 1.08;
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.24, 0.24, 7), dark);
    shorts.position.y = 0.68;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 0), skin);
    head.position.y = 1.56;
    for (const x of [-0.1, 0.1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.58, 0.12), skin);
      leg.geometry.translate(0, -0.29, 0);
      leg.position.set(x, 0.6, 0);
      this.legs.push(leg);
      this.root.add(leg);
    }
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), dark);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = -0.3;
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.016, 5, 14), new THREE.MeshLambertMaterial({ color: 0xf5f5f5 }));
    frame.position.z = -0.6;
    frame.rotation.y = Math.PI / 2;
    const strings = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 14),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
    );
    strings.position.copy(frame.position);
    strings.rotation.y = Math.PI / 2;
    this.pivot.add(handle, frame, strings);
    this.pivot.position.set(0.24, 1.1, 0);
    this.root.add(torso, shorts, head, this.pivot);
  }

  setShirt(color: number): void {
    this.shirt.color.setHex(color);
  }

  /**
   * Pose for one frame. The racket sweeps from behind the right shoulder to the left side; at the sweet tick it
   * points at the front wall.
   */
  pose(x: number, z: number, speed: number, swingT: number, dt: number): void {
    this.root.position.set(x, 0, z);
    this.stride += speed * dt * 7;
    const amp = Math.min(1, speed / 2.5) * 0.5;
    this.legs[0]!.rotation.x = Math.sin(this.stride) * amp;
    this.legs[1]!.rotation.x = -Math.sin(this.stride) * amp;
    if (swingT < 0) {
      this.pivot.rotation.set(0.5, -0.9, 0);
      return;
    }
    const t = swingT / SWING_TICKS;
    const sweet = SWING_SWEET / SWING_TICKS;
    const yaw = t < sweet ? -1.7 + (t / sweet) * 1.7 : ((t - sweet) / (1 - sweet)) * 1.9;
    this.pivot.rotation.set(0.25, yaw, 0);
  }
}
