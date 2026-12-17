import * as THREE from 'three';
import { STAMINA_LOW } from '../sim/constants';

const MAX_DROPS = 48;
/** Drops per second per player at zero stamina; scales linearly from STAMINA_LOW down. */
const RATE_AT_ZERO = 14;
const LIFE_S = 0.7;
const GRAVITY = 7;
const HEAD_Y = 1.7;

interface Drop {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number;
}

export interface SweatSource {
  x: number;
  z: number;
  stamina: number;
  active: boolean;
}

/** 低體力時從球員頭部甩出的像素汗珠（只在畫面上，不進 sim） */
export class SweatLayer {
  readonly root: THREE.Points;
  private readonly pos = new Float32Array(MAX_DROPS * 3);
  private readonly drops: Drop[] = [];
  private readonly owed = [0, 0];
  /** 減少動態：汗珠數量減半 */
  reduceMotion = false;

  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.PointsMaterial({ color: 0xbfe6ff, size: 0.06, sizeAttenuation: true, transparent: true, opacity: 0.9, depthWrite: false });
    this.root = new THREE.Points(geo, mat);
    this.root.frustumCulled = false;
    this.root.renderOrder = 4;
  }

  /** 目前畫面上的汗珠數 */
  get count(): number {
    return this.drops.length;
  }

  update(dt: number, players: readonly SweatSource[]): void {
    players.forEach((p, i) => {
      const tired = p.active ? Math.max(0, Math.min(1, (STAMINA_LOW - p.stamina) / STAMINA_LOW)) : 0;
      this.owed[i] = tired > 0 ? this.owed[i]! + RATE_AT_ZERO * tired * dt * (this.reduceMotion ? 0.5 : 1) : 0;
      while (this.owed[i]! >= 1) {
        this.owed[i]! -= 1;
        this.spawn(p);
      }
    });
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]!;
      d.life -= dt;
      if (d.life <= 0 || d.y <= 0.02) {
        this.drops.splice(i, 1);
        continue;
      }
      d.vy -= GRAVITY * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
    }
    this.drops.forEach((d, i) => this.pos.set([d.x, d.y, d.z], i * 3));
    this.root.geometry.setDrawRange(0, this.drops.length);
    this.root.geometry.attributes.position!.needsUpdate = true;
  }

  private spawn(p: SweatSource): void {
    if (this.drops.length >= MAX_DROPS) this.drops.shift();
    const a = Math.random() * Math.PI * 2;
    const out = 0.5 + Math.random() * 0.6;
    this.drops.push({
      x: p.x + Math.cos(a) * 0.12,
      y: HEAD_Y + Math.random() * 0.1,
      z: p.z + Math.sin(a) * 0.12,
      vx: Math.cos(a) * out,
      vy: 0.8 + Math.random() * 0.8,
      vz: Math.sin(a) * out,
      life: LIFE_S * (0.7 + Math.random() * 0.3),
    });
  }

  dispose(): void {
    this.root.geometry.dispose();
    (this.root.material as THREE.PointsMaterial).dispose();
  }
}
