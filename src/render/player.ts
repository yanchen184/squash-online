import * as THREE from 'three';
import type { PlayerAnimation } from '../sim/anim';
import { SWING_SWEET, SWING_TICKS } from '../sim/constants';
import type { MotionTransform, StrokeKind } from './motion';

const LABEL_W = 256;
const LABEL_H = 64;

/**
 * What the scene needs from a player model. The scene passes the sim's animation state; the model decides what to draw.
 */
export interface PlayerRenderer {
  readonly root: THREE.Object3D;
  setShirt(color: number): void;
  pose(x: number, z: number, anim: PlayerAnimation, swingT: number, motion?: PlayerMotion): void;
}

/** 表現層加在 sim 動畫上的動作：變形與目前揮拍型態 */
export interface PlayerMotion {
  transform: MotionTransform;
  stroke: StrokeKind;
  /** 揮拍側在畫面右為 1、左為 -1 */
  hand: 1 | -1;
}

export type PlayerFactory = (shirt: number) => PlayerRenderer;

/** Greybox player: a capsule body with a facing nose, a racket on a shoulder pivot and its animation state as a label. */
export class PlayerModel implements PlayerRenderer {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly shirt: THREE.MeshLambertMaterial;
  private readonly pivot = new THREE.Group();
  private readonly labelCtx: CanvasRenderingContext2D | null;
  private readonly labelTex: THREE.CanvasTexture;
  private labelText = '';

  constructor(shirtColor: number) {
    this.shirt = new THREE.MeshLambertMaterial({ color: shirtColor });
    const dark = new THREE.MeshLambertMaterial({ color: 0x1f2430 });
    const capsule = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 1.1, 6, 14), this.shirt);
    capsule.position.y = 0.81;
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.18), dark);
    nose.position.set(0, 1.45, -0.27);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 6), dark);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = -0.3;
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.016, 5, 14), new THREE.MeshLambertMaterial({ color: 0xf5f5f5 }));
    frame.position.z = -0.6;
    frame.rotation.y = Math.PI / 2;
    this.pivot.add(handle, frame);
    this.pivot.position.set(0.3, 1.1, 0);
    this.body.add(capsule, nose, this.pivot);

    const canvas = document.createElement('canvas');
    canvas.width = LABEL_W;
    canvas.height = LABEL_H;
    this.labelCtx = canvas.getContext('2d');
    this.labelTex = new THREE.CanvasTexture(canvas);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.labelTex, depthTest: false, transparent: true }));
    label.scale.set(1.2, 0.3, 1);
    label.position.y = 2.15;
    label.renderOrder = 10;
    this.root.add(this.body, label);
  }

  setShirt(color: number): void {
    this.shirt.color.setHex(color);
  }

  /** Pose for one frame from the sim's animation state. Three.js yaw is the negative of the sim's facing. */
  pose(x: number, z: number, anim: PlayerAnimation, swingT: number): void {
    this.root.position.set(x, 0, z);
    this.body.rotation.set(0, -anim.facing, 0);
    if (anim.state === 'dive') this.body.rotation.x = -1.25;
    else if (anim.state === 'lunge') this.body.rotation.x = -0.45;
    else if (anim.state === 'run') this.body.rotation.x = -0.15;
    const hop = anim.state === 'celebrate' ? Math.abs(Math.sin(anim.t * 0.25)) * 0.3 : 0;
    this.body.position.y = hop;
    this.body.scale.y = anim.state === 'dejected' ? 0.88 : 1;
    this.setLabel(anim.state);
    if (swingT < 0) {
      this.pivot.rotation.set(0.5, -0.9, 0);
      return;
    }
    const t = swingT / SWING_TICKS;
    const sweet = SWING_SWEET / SWING_TICKS;
    const yaw = t < sweet ? -1.7 + (t / sweet) * 1.7 : ((t - sweet) / (1 - sweet)) * 1.9;
    this.pivot.rotation.set(0.25, yaw, 0);
  }

  private setLabel(text: string): void {
    if (text === this.labelText || !this.labelCtx) return;
    this.labelText = text;
    const c = this.labelCtx;
    c.clearRect(0, 0, LABEL_W, LABEL_H);
    c.fillStyle = 'rgba(15, 18, 26, 0.72)';
    c.beginPath();
    c.roundRect(8, 6, LABEL_W - 16, LABEL_H - 12, 24);
    c.fill();
    c.fillStyle = '#ffffff';
    c.font = '600 30px system-ui, sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, LABEL_W / 2, LABEL_H / 2 + 1);
    this.labelTex.needsUpdate = true;
  }
}
