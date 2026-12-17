import * as THREE from 'three';
import type { GridSheet } from '../assets';
import { showCell } from './textures';

export type FxName = 'wall_mark' | 'dust_small' | 'dust_big' | 'sweat' | 'spark' | 'spark_big' | 'ball' | 'streak';

export interface FxAtlas {
  sheet: GridSheet & { names: string[] };
  texture: THREE.Texture;
}

function cellTexture(atlas: FxAtlas, name: FxName): THREE.Texture {
  const index = atlas.sheet.names.indexOf(name);
  if (index < 0) throw new Error(`特效圖集缺少 ${name}`);
  const texture = atlas.texture.clone();
  showCell(texture, index % atlas.sheet.cols, Math.floor(index / atlas.sheet.cols), atlas.sheet.cols, atlas.sheet.rows);
  return texture;
}

/** 球打到牆的印痕：貼在牆面上，數秒內漸淡 */
export class WallMarks {
  readonly group = new THREE.Group();
  private readonly marks: { mesh: THREE.Mesh; age: number }[] = [];
  private readonly geometry = new THREE.PlaneGeometry(0.22, 0.22);
  private readonly texture: THREE.Texture;

  constructor(atlas: FxAtlas, private readonly lifetime = 4, private readonly max = 24) {
    this.texture = cellTexture(atlas, 'wall_mark');
  }

  /** position 為牆面上的點，normal 指向球場內 */
  add(position: THREE.Vector3, normal: THREE.Vector3): void {
    const material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, opacity: 0.9 });
    const mesh = new THREE.Mesh(this.geometry, material);
    mesh.position.copy(position).addScaledVector(normal, 0.01);
    mesh.lookAt(position.clone().add(normal));
    mesh.rotateZ(Math.random() * Math.PI * 2);
    const s = 0.8 + Math.random() * 0.5;
    mesh.scale.set(s, s, 1);
    this.group.add(mesh);
    this.marks.push({ mesh, age: 0 });
    while (this.marks.length > this.max) this.remove(0);
  }

  update(dt: number): void {
    for (let i = this.marks.length - 1; i >= 0; i -= 1) {
      const mark = this.marks[i];
      mark.age += dt;
      const material = mark.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = 0.9 * Math.max(0, 1 - mark.age / this.lifetime);
      if (mark.age >= this.lifetime) this.remove(i);
    }
  }

  get count(): number {
    return this.marks.length;
  }

  private remove(i: number): void {
    const [mark] = this.marks.splice(i, 1);
    this.group.remove(mark.mesh);
    (mark.mesh.material as THREE.Material).dispose();
  }
}

interface Particle {
  sprite: THREE.Sprite;
  velocity: THREE.Vector3;
  age: number;
  life: number;
  grow: number;
  gravity: number;
  baseSize: number;
}

/** 擊球塵粒、汗滴、擊球火花 */
export class Particles {
  readonly group = new THREE.Group();
  private readonly particles: Particle[] = [];
  private readonly textures: Record<'dust_small' | 'dust_big' | 'sweat' | 'spark' | 'spark_big', THREE.Texture>;

  constructor(atlas: FxAtlas) {
    this.textures = {
      dust_small: cellTexture(atlas, 'dust_small'),
      dust_big: cellTexture(atlas, 'dust_big'),
      sweat: cellTexture(atlas, 'sweat'),
      spark: cellTexture(atlas, 'spark'),
      spark_big: cellTexture(atlas, 'spark_big'),
    };
  }

  dust(position: THREE.Vector3, amount = 5): void {
    for (let i = 0; i < amount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.3 + Math.random() * 0.6;
      this.spawn(i % 2 ? 'dust_small' : 'dust_big', position, new THREE.Vector3(Math.cos(angle) * speed, 0.25 + Math.random() * 0.3, Math.sin(angle) * speed), {
        life: 0.6 + Math.random() * 0.4,
        size: 0.18 + Math.random() * 0.12,
        grow: 1.6,
        gravity: -0.4,
      });
    }
  }

  sweat(position: THREE.Vector3, amount = 4): void {
    for (let i = 0; i < amount; i += 1) {
      const v = new THREE.Vector3((Math.random() - 0.5) * 1.6, 1 + Math.random() * 1.2, (Math.random() - 0.5) * 1.6);
      this.spawn('sweat', position, v, { life: 0.7, size: 0.07, grow: 0, gravity: 9.8 });
    }
  }

  spark(position: THREE.Vector3, big = false): void {
    this.spawn(big ? 'spark_big' : 'spark', position, new THREE.Vector3(), { life: big ? 0.28 : 0.18, size: big ? 0.55 : 0.32, grow: 0.8, gravity: 0 });
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.age += dt;
      p.velocity.y -= p.gravity * dt;
      p.sprite.position.addScaledVector(p.velocity, dt);
      if (p.sprite.position.y < 0.02) {
        p.sprite.position.y = 0.02;
        p.velocity.set(0, 0, 0);
      }
      const k = p.age / p.life;
      const size = p.baseSize * (1 + p.grow * k);
      p.sprite.scale.set(size, size, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - k * k);
      if (p.age >= p.life) {
        this.group.remove(p.sprite);
        (p.sprite.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      }
    }
  }

  get count(): number {
    return this.particles.length;
  }

  private spawn(
    kind: keyof Particles['textures'],
    position: THREE.Vector3,
    velocity: THREE.Vector3,
    o: { life: number; size: number; grow: number; gravity: number },
  ): void {
    const material = new THREE.SpriteMaterial({ map: this.textures[kind], transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(position);
    sprite.scale.set(o.size, o.size, 1);
    this.group.add(sprite);
    this.particles.push({ sprite, velocity, age: 0, life: o.life, grow: o.grow, gravity: o.gravity, baseSize: o.size });
  }
}

/** 球與殘影拖尾：最近位置畫成漸淡、漸小的殘影 */
export class BallTrail {
  readonly group = new THREE.Group();
  readonly ball: THREE.Sprite;
  private readonly ghosts: THREE.Sprite[] = [];
  private readonly history: THREE.Vector3[] = [];

  constructor(atlas: FxAtlas, private readonly length = 9, private readonly radius = 0.06) {
    const texture = cellTexture(atlas, 'ball');
    this.ball = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
    this.ball.scale.set(radius * 2.4, radius * 2.4, 1);
    for (let i = 0; i < length; i += 1) {
      const ghost = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
      ghost.visible = false;
      this.ghosts.push(ghost);
      this.group.add(ghost);
    }
    this.group.add(this.ball);
  }

  /** 每幀呼叫一次，傳入球的新位置；speed 越快殘影越明顯 */
  update(position: THREE.Vector3, speed: number): void {
    this.ball.position.copy(position);
    this.history.unshift(position.clone());
    if (this.history.length > this.length + 1) this.history.length = this.length + 1;
    const strength = Math.min(1, speed / 18);
    this.ghosts.forEach((ghost, i) => {
      const p = this.history[i + 1];
      ghost.visible = Boolean(p) && strength > 0.05;
      if (!p) return;
      const k = 1 - (i + 1) / (this.length + 1);
      ghost.position.copy(p);
      const s = this.radius * 2.4 * (0.4 + 0.6 * k);
      ghost.scale.set(s, s, 1);
      (ghost.material as THREE.SpriteMaterial).opacity = 0.55 * k * strength;
    });
  }

  reset(): void {
    this.history.length = 0;
  }
}

/** 重擊鏡頭輕震；reducedMotion 時完全不動 */
export class CameraShake {
  private trauma = 0;
  reducedMotion = false;
  readonly offset = new THREE.Vector3();

  kick(amount: number): void {
    if (this.reducedMotion) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(time: number, dt: number): THREE.Vector3 {
    this.trauma = Math.max(0, this.trauma - dt * 2.2);
    if (this.reducedMotion || this.trauma === 0) return this.offset.set(0, 0, 0);
    const k = this.trauma * this.trauma * 0.09;
    return this.offset.set(Math.sin(time * 61.3) * k, Math.sin(time * 47.9 + 1.3) * k, Math.sin(time * 53.1 + 2.1) * k * 0.5);
  }

  get active(): boolean {
    return this.trauma > 0;
  }
}
