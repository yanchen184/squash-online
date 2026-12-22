import * as THREE from 'three';
import { clearFrame, composite, createFrame, createFx, type FxFrame, type FxInstance, type FxModule } from 'pixelfx';
import { EFFECTS, type EffectName, resolveEffect } from './catalog';

/** 同時存在的特效上限；超過時先收掉最舊的 */
const MAX_LIVE = 6;
/** 平均幀時間超過這個毫秒數就改用精簡特效 */
const SLOW_FRAME_MS = 22;
const STREAK_LINES = 6;

interface Live {
  fx: FxInstance;
  frame: FxFrame;
  ctx: CanvasRenderingContext2D;
  image: ImageData;
  texture: THREE.CanvasTexture;
  sprite: THREE.Sprite;
}

/**
 * PixelFX 特效層：每個特效畫進自己的小 canvas，當成貼圖貼在場景裡的看板上（永遠面向鏡頭）。
 * 模組用 dynamic import 載入，載好前要求的特效直接略過。
 */
export class EffectLayer {
  readonly root = new THREE.Group();
  private readonly modules = new Map<EffectName, FxModule>();
  private readonly live: Live[] = [];
  private frameMs = 16;
  private readonly streak: THREE.LineSegments;
  private readonly streakPos: Float32Array;
  private streakLife = 0;
  private readonly streakDir = new THREE.Vector3();
  /** 減少動態：重特效換成精簡版 */
  reduceMotion = false;
  onError: (error: unknown) => void = (error) => console.error(error);

  constructor() {
    for (const name of Object.keys(EFFECTS) as EffectName[]) {
      EFFECTS[name]
        .load()
        .then((mod) => this.modules.set(name, mod))
        .catch((error: unknown) => this.onError(error));
    }
    this.streakPos = new Float32Array(STREAK_LINES * 2 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.streakPos, 3));
    this.streak = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    this.streak.visible = false;
    this.streak.frustumCulled = false;
    this.root.add(this.streak);
  }

  /** 掉幀或減少動態時為 true */
  get lite(): boolean {
    return this.reduceMotion || this.frameMs > SLOW_FRAME_MS;
  }

  get liveCount(): number {
    return this.live.length;
  }

  /** 已載入、可以播放的特效數 */
  get loaded(): number {
    return this.modules.size;
  }

  /** 在世界座標 p 播一個特效；flip 讓有方向的特效左右翻；palette 換掉預設色盤 */
  play(name: EffectName, p: THREE.Vector3, flip = false, palette?: readonly string[]): boolean {
    const resolved = resolveEffect(name, this.lite);
    if (!resolved) return false;
    const mod = this.modules.get(resolved);
    if (!mod) return false;
    const spec = EFFECTS[resolved];
    const [w, h] = mod.meta.size ?? [64, 64];
    const [ox, oy] = mod.meta.origin ?? [w / 2, h / 2];
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false }));
    sprite.center.set(ox / w, 1 - oy / h);
    sprite.scale.set(w / spec.ppm, h / spec.ppm, 1);
    sprite.position.copy(p);
    sprite.renderOrder = 5;
    this.root.add(sprite);
    const fx = createFx(mod, { ...spec.options, ...(palette ? { palette } : {}), x: ox, y: oy, flip });
    while (this.live.length >= MAX_LIVE) this.remove(0);
    this.live.push({ fx, frame: createFrame(w, h), ctx, image: ctx.createImageData(w, h), texture, sprite });
    return true;
  }

  /** 殺球、擦邊球的速度線：沿球的速度方向拖在球後面 */
  speedLines(velocity: THREE.Vector3): void {
    if (this.reduceMotion) return;
    this.streakDir.copy(velocity).normalize();
    this.streakLife = 0.35;
  }

  update(dt: number, ball: THREE.Vector3): void {
    this.frameMs += (dt * 1000 - this.frameMs) * 0.05;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i]!;
      l.fx.update(dt);
      if (l.fx.done()) {
        this.remove(i);
        continue;
      }
      clearFrame(l.frame);
      l.fx.draw(l.frame);
      composite(l.frame, l.image.data);
      l.ctx.putImageData(l.image, 0, 0);
      l.texture.needsUpdate = true;
    }
    this.updateStreak(dt, ball);
  }

  private updateStreak(dt: number, ball: THREE.Vector3): void {
    this.streakLife = Math.max(0, this.streakLife - dt);
    const on = this.streakLife > 0;
    this.streak.visible = on;
    if (!on) return;
    const side = new THREE.Vector3(0, 1, 0).cross(this.streakDir);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize();
    const up = new THREE.Vector3().crossVectors(this.streakDir, side).normalize();
    for (let i = 0; i < STREAK_LINES; i++) {
      const a = (i / STREAK_LINES) * Math.PI * 2;
      const r = 0.12 + (i % 2) * 0.06;
      const ox = Math.cos(a) * r;
      const oy = Math.sin(a) * r;
      const len = 0.6 + (i % 3) * 0.25;
      const start = ball.clone().addScaledVector(side, ox).addScaledVector(up, oy).addScaledVector(this.streakDir, -0.15);
      const end = start.clone().addScaledVector(this.streakDir, -len);
      this.streakPos.set([start.x, start.y, start.z, end.x, end.y, end.z], i * 6);
    }
    this.streak.geometry.attributes.position!.needsUpdate = true;
    (this.streak.material as THREE.LineBasicMaterial).opacity = Math.min(1, this.streakLife / 0.2) * 0.8;
  }

  private remove(i: number): void {
    const l = this.live[i]!;
    this.root.remove(l.sprite);
    l.texture.dispose();
    l.sprite.material.dispose();
    this.live.splice(i, 1);
  }

  dispose(): void {
    while (this.live.length) this.remove(0);
    this.streak.geometry.dispose();
    (this.streak.material as THREE.LineBasicMaterial).dispose();
  }
}
