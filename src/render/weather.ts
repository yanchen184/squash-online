import * as THREE from 'three';
import { COURT } from '../art/court/dimensions';
import type { CourtThemeId } from '../art/court/themes';
import type { WeatherId } from '../game/weather';

type ParticleKind = 'none' | 'fireflies' | 'petals' | 'snow';

interface WeatherLook {
  skyTop: number;
  horizon: number;
  /** 戶外球場外圍地面 */
  ground: number;
  /** 球場燈光乘上的顏色與強度；強度不低於 0.8，球與影子維持清楚 */
  tint: number;
  light: number;
  particles: ParticleKind;
  stars: boolean;
  aurora: boolean;
  /** 太陽或月亮：顏色、仰角（度）、半徑（公尺） */
  disc: { color: number; elevation: number; radius: number } | null;
}

export const WEATHER_LOOKS: Record<WeatherId, WeatherLook> = {
  clear: { skyTop: 0x3d8fe0, horizon: 0xbfe3ff, ground: 0x6f8f5a, tint: 0xffffff, light: 1.05, particles: 'none', stars: false, aurora: false, disc: { color: 0xfffbe0, elevation: 30, radius: 2.2 } },
  dusk: { skyTop: 0x3b2a6b, horizon: 0xff9a5a, ground: 0x5a4a52, tint: 0xffc49a, light: 0.9, particles: 'none', stars: false, aurora: false, disc: { color: 0xffb070, elevation: 3, radius: 3 } },
  night: { skyTop: 0x050a1e, horizon: 0x1b2a4a, ground: 0x1c2630, tint: 0xb8c8ff, light: 0.85, particles: 'fireflies', stars: true, aurora: false, disc: { color: 0xf4f1dc, elevation: 14, radius: 1.4 } },
  sakura: { skyTop: 0x8fc4f0, horizon: 0xffe3ee, ground: 0x8a9a6a, tint: 0xfff0f4, light: 1, particles: 'petals', stars: false, aurora: false, disc: { color: 0xfffbe8, elevation: 34, radius: 2 } },
  snow: { skyTop: 0x9aa8b8, horizon: 0xe6ecf2, ground: 0xe8eef4, tint: 0xe8f0ff, light: 0.95, particles: 'snow', stars: false, aurora: false, disc: null },
  aurora: { skyTop: 0x020814, horizon: 0x0d2a3a, ground: 0x1a2a34, tint: 0xa8ffe0, light: 0.85, particles: 'none', stars: true, aurora: true, disc: null },
};

/** 每種粒子在全速時的數量；畫面掉幀時自動減半，最低到 MIN_SHARE */
const PARTICLE_COUNT: Record<ParticleKind, number> = { none: 0, fireflies: 90, petals: 260, snow: 420 };
const MIN_SHARE = 0.25;
/** 換天氣後這段時間不量幀時間（載入貼圖、編譯 shader 的卡頓不算） */
const WARMUP_S = 2;
/** 平均每幀超過這個毫秒數（約 50fps）就減粒子 */
const SLOW_FRAME_MS = 20;
const SKY_RADIUS = 55;
const HALF = COURT.WIDTH / 2;
/** 粒子活動範圍（美術球場座標） */
const SPAN = { x: 11, yMax: 7, zMin: -10, zMax: 14 };

/** 球場與鏡頭之間那一柱空間：粒子不進去，不會擋到球與影子 */
function insideCourtColumn(x: number, z: number): boolean {
  return Math.abs(x) < HALF + 0.6 && z > -0.6;
}

function softDot(draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function particleTexture(kind: ParticleKind): THREE.CanvasTexture {
  return softDot((ctx) => {
    if (kind === 'petals') {
      ctx.fillStyle = '#ffc4d8';
      ctx.beginPath();
      ctx.ellipse(16, 16, 12, 7, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff9fbf';
      ctx.beginPath();
      ctx.ellipse(20, 14, 5, 3, 0.5, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    const core = kind === 'fireflies' ? 'rgba(230,255,140,1)' : 'rgba(255,255,255,1)';
    g.addColorStop(0, core);
    g.addColorStop(kind === 'fireflies' ? 0.25 : 0.5, core);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  });
}

const SKY_VERT = `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = `uniform vec3 top; uniform vec3 horizon; varying vec3 vDir;
void main() { float h = clamp(vDir.y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, pow(h, 0.7)), 1.0); }`;
const AURORA_FRAG = `uniform float time; varying vec2 vUv;
void main() {
  float wave = sin(vUv.x * 9.0 + time * 0.6) * 0.5 + sin(vUv.x * 23.0 - time * 0.9) * 0.2;
  float band = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.35 + wave * 0.15, 1.0, vUv.y));
  vec3 color = mix(vec3(0.15, 1.0, 0.55), vec3(0.6, 0.3, 1.0), vUv.y);
  gl_FragColor = vec4(color, band * 0.55 * (0.7 + 0.3 * sin(vUv.x * 5.0 + time)));
}`;
const UV_VERT = `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

interface LightBase {
  color: THREE.Color;
  intensity: number;
}

/**
 * 天氣的畫面層。玻璃場是戶外：天空、太陽或月亮、星星、極光與粒子；
 * 俱樂部場是室內：只改燈光色調，並在兩側背景牆上開窗看到外面的天色。
 */
export class WeatherLayer {
  readonly root = new THREE.Group();
  private readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private readonly outdoor = new THREE.Group();
  private readonly indoor = new THREE.Group();
  private readonly auroraMat: THREE.ShaderMaterial;
  private readonly aurora: THREE.Group = new THREE.Group();
  private readonly stars: THREE.Points;
  private readonly disc: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private particles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial> | null = null;
  private velocity: Float32Array = new Float32Array(0);
  private phase: Float32Array = new Float32Array(0);
  private kind: ParticleKind = 'none';
  private time = 0;
  private frameMs = 1000 / 60;
  private slowFor = 0;
  private warmup = WARMUP_S;
  private share = 1;
  private current: { weather: WeatherId; court: CourtThemeId } | null = null;
  private readonly lightBase = new WeakMap<THREE.Light, LightBase>();

  constructor() {
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(SKY_RADIUS, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    );
    this.sky.renderOrder = -10;
    this.sky.position.set(0, 0, COURT.LENGTH / 2);

    const starPos = new Float32Array(400 * 3);
    let s = 1;
    const rand = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 400; i++) {
      const az = rand() * Math.PI * 2;
      const el = 0.05 + rand() * 1.3;
      const r = SKY_RADIUS - 2;
      starPos.set([Math.cos(az) * Math.cos(el) * r, Math.sin(el) * r, COURT.LENGTH / 2 + Math.sin(az) * Math.cos(el) * r], i * 3);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));

    this.disc = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicMaterial({ fog: false, transparent: true }));

    this.auroraMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: UV_VERT,
      fragmentShader: AURORA_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
    });
    for (const [x, z, rot] of [[-14, -38, 0.25], [16, -40, -0.3], [0, -46, 0]] as const) {
      const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(40, 14, 1, 1), this.auroraMat);
      ribbon.position.set(x, 9, z);
      ribbon.rotation.y = rot;
      this.aurora.add(ribbon);
    }

    this.outdoor.add(this.sky, this.stars, this.disc, this.aurora);
    this.root.add(this.outdoor, this.indoor);
  }

  get active(): { weather: WeatherId; court: CourtThemeId; particles: number } | null {
    return this.current ? { ...this.current, particles: this.visibleParticles } : null;
  }

  private get visibleParticles(): number {
    return this.particles ? this.particles.geometry.drawRange.count : 0;
  }

  /** 套用天氣；courtGroup 是已載入的美術球場，用來調燈光、藏室內背景板 */
  apply(weather: WeatherId, court: CourtThemeId, courtGroup: THREE.Group, scene: THREE.Scene): void {
    this.current = { weather, court };
    this.warmup = WARMUP_S;
    this.slowFor = 0;
    const look = WEATHER_LOOKS[weather];
    const outdoor = court === 'glass';
    this.outdoor.visible = outdoor;
    this.indoor.visible = !outdoor;
    this.tintLights(courtGroup, look);
    courtGroup.traverse((o) => {
      if (o.name === 'backdrop') o.visible = !outdoor;
      if (o.name === 'apron' && o instanceof THREE.Mesh) {
        const base = (o.userData.baseColor as number | undefined) ?? (o.material as THREE.MeshStandardMaterial).color.getHex();
        o.userData.baseColor = base;
        (o.material as THREE.MeshStandardMaterial).color.setHex(outdoor ? look.ground : base);
      }
    });
    if (outdoor) {
      this.sky.material.uniforms.top!.value.setHex(look.skyTop);
      this.sky.material.uniforms.horizon!.value.setHex(look.horizon);
      scene.background = new THREE.Color(look.horizon);
      scene.fog = new THREE.Fog(look.horizon, 16, 48);
      this.stars.visible = look.stars;
      this.aurora.visible = look.aurora;
      this.placeDisc(look);
      this.setParticles(look.particles);
    } else {
      this.buildWindows(look);
      this.setParticles('none');
    }
  }

  /** 移除天氣，燈光回到球場原本的設定 */
  clear(courtGroup: THREE.Group | null): void {
    this.current = null;
    this.outdoor.visible = false;
    this.indoor.visible = false;
    this.setParticles('none');
    if (!courtGroup) return;
    courtGroup.traverse((o) => {
      if (o instanceof THREE.Light) {
        const base = this.lightBase.get(o);
        if (base) {
          o.color.copy(base.color);
          o.intensity = base.intensity;
        }
      }
      if (o.name === 'backdrop') o.visible = true;
    });
  }

  private tintLights(group: THREE.Group, look: WeatherLook): void {
    const tint = new THREE.Color(look.tint);
    group.traverse((o) => {
      if (!(o instanceof THREE.Light)) return;
      let base = this.lightBase.get(o);
      if (!base) {
        base = { color: o.color.clone(), intensity: o.intensity };
        this.lightBase.set(o, base);
      }
      o.color.copy(base.color).multiply(tint);
      o.intensity = base.intensity * look.light;
    });
  }

  private placeDisc(look: WeatherLook): void {
    this.disc.visible = look.disc !== null;
    if (!look.disc) return;
    const el = THREE.MathUtils.degToRad(look.disc.elevation);
    const r = SKY_RADIUS - 4;
    this.disc.position.set(-r * 0.3 * Math.cos(el), r * Math.sin(el), COURT.LENGTH / 2 - r * 0.95 * Math.cos(el));
    this.disc.scale.setScalar(look.disc.radius);
    this.disc.lookAt(0, 2, COURT.LENGTH);
    this.disc.material.color.setHex(look.disc.color);
  }

  private buildWindows(look: WeatherLook): void {
    for (const child of [...this.indoor.children]) {
      this.indoor.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.MeshBasicMaterial).map?.dispose();
        (child.material as THREE.Material).dispose();
      }
    }
    const texture = windowTexture(look);
    const material = new THREE.MeshBasicMaterial({ map: texture, fog: false });
    const side = HALF + 6.4;
    for (const z of [-3.5, 0, 3.5]) {
      for (const sign of [-1, 1]) {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.5), material);
        pane.position.set(sign * side, 4.9, z);
        pane.rotation.y = sign < 0 ? Math.PI / 2 : -Math.PI / 2;
        this.indoor.add(pane);
      }
    }
  }

  private setParticles(kind: ParticleKind): void {
    if (this.particles) {
      this.outdoor.remove(this.particles);
      this.particles.geometry.dispose();
      this.particles.material.map?.dispose();
      this.particles.material.dispose();
      this.particles = null;
    }
    this.kind = kind;
    const count = PARTICLE_COUNT[kind];
    if (count === 0) return;
    const pos = new Float32Array(count * 3);
    this.velocity = new Float32Array(count * 3);
    this.phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.spawn(pos, i, Math.random() * SPAN.yMax);
      this.phase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setDrawRange(0, Math.round(count * this.share));
    const size = kind === 'snow' ? 0.14 : kind === 'petals' ? 0.26 : 0.34;
    const material = new THREE.PointsMaterial({
      map: particleTexture(kind),
      size,
      transparent: true,
      depthWrite: false,
      opacity: kind === 'snow' ? 0.9 : 1,
      blending: kind === 'fireflies' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.particles = new THREE.Points(geo, material);
    this.particles.frustumCulled = false;
    this.outdoor.add(this.particles);
  }

  /** 在活動範圍內、球場柱體外放一顆粒子 */
  private spawn(pos: Float32Array, i: number, y: number): void {
    let x = 0;
    let z = 0;
    do {
      x = (Math.random() * 2 - 1) * SPAN.x;
      z = SPAN.zMin + Math.random() * (SPAN.zMax - SPAN.zMin);
    } while (insideCourtColumn(x, z));
    pos[i * 3] = x;
    pos[i * 3 + 1] = this.kind === 'fireflies' ? 0.3 + Math.random() * 3 : y;
    pos[i * 3 + 2] = z;
    const fall = this.kind === 'snow' ? 0.6 + Math.random() * 0.5 : this.kind === 'petals' ? 0.7 + Math.random() * 0.4 : 0;
    this.velocity[i * 3] = this.kind === 'petals' ? 0.5 + Math.random() * 0.4 : (Math.random() - 0.5) * 0.2;
    this.velocity[i * 3 + 1] = -fall;
    this.velocity[i * 3 + 2] = (Math.random() - 0.5) * 0.2;
  }

  update(dt: number): void {
    this.time += dt;
    this.auroraMat.uniforms.time!.value = this.time;
    this.adapt(dt);
    const p = this.particles;
    if (!p || !this.outdoor.visible) return;
    const pos = p.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const n = p.geometry.drawRange.count;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      const ph = this.phase[i]!;
      if (this.kind === 'fireflies') {
        arr[k] = arr[k]! + Math.sin(this.time * 0.7 + ph) * dt * 0.4;
        arr[k + 1] = arr[k + 1]! + Math.cos(this.time * 0.9 + ph * 1.3) * dt * 0.25;
        arr[k + 2] = arr[k + 2]! + Math.sin(this.time * 0.5 + ph * 0.7) * dt * 0.4;
      } else {
        const sway = Math.sin(this.time * 1.3 + ph) * (this.kind === 'petals' ? 0.6 : 0.3);
        arr[k] = arr[k]! + (this.velocity[k]! + sway) * dt;
        arr[k + 1] = arr[k + 1]! + this.velocity[k + 1]! * dt;
        arr[k + 2] = arr[k + 2]! + this.velocity[k + 2]! * dt;
      }
      const outside = arr[k + 1]! < 0 || Math.abs(arr[k]!) > SPAN.x || insideCourtColumn(arr[k]!, arr[k + 2]!);
      if (outside) this.spawn(arr, i, SPAN.yMax);
    }
    pos.needsUpdate = true;
    if (this.kind === 'fireflies') p.material.opacity = 0.75 + Math.sin(this.time * 3) * 0.25;
  }

  /** 平均幀時間超過 SLOW_FRAME_MS 一秒以上就把粒子減半 */
  private adapt(dt: number): void {
    if (this.warmup > 0) {
      this.warmup -= dt;
      return;
    }
    this.frameMs += (Math.min(dt, 0.1) * 1000 - this.frameMs) * 0.05;
    this.slowFor = this.frameMs > SLOW_FRAME_MS ? this.slowFor + dt : 0;
    if (this.slowFor < 1 || this.share <= MIN_SHARE) return;
    this.slowFor = 0;
    this.share = Math.max(MIN_SHARE, this.share / 2);
    if (this.particles) this.particles.geometry.setDrawRange(0, Math.round(PARTICLE_COUNT[this.kind] * this.share));
  }
}

/** 窗景：天空漸層、太陽或月亮、星星或極光，加上窗框 */
function windowTexture(look: WeatherLook): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
  const g = ctx.createLinearGradient(0, 0, 0, 80);
  g.addColorStop(0, hex(look.skyTop));
  g.addColorStop(1, hex(look.horizon));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 80);
  if (look.stars) {
    ctx.fillStyle = '#ffffff';
    for (let i = 0; i < 30; i++) ctx.fillRect((i * 53) % 128, (i * 29) % 50, 1, 1);
  }
  if (look.aurora) {
    ctx.fillStyle = 'rgba(60,255,150,0.45)';
    ctx.beginPath();
    ctx.moveTo(0, 40);
    for (let x = 0; x <= 128; x += 8) ctx.lineTo(x, 26 + Math.sin(x / 14) * 8);
    ctx.lineTo(128, 48);
    ctx.lineTo(0, 52);
    ctx.fill();
  }
  if (look.disc) {
    ctx.fillStyle = hex(look.disc.color);
    ctx.beginPath();
    ctx.arc(92, 72 - look.disc.elevation * 1.4, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  if (look.particles === 'snow' || look.particles === 'petals') {
    ctx.fillStyle = look.particles === 'snow' ? '#ffffff' : '#ffb8d0';
    for (let i = 0; i < 40; i++) ctx.fillRect((i * 37) % 128, (i * 23) % 80, 2, 2);
  }
  ctx.strokeStyle = '#3a2516';
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, 128, 80);
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(64, 0);
  ctx.lineTo(64, 80);
  ctx.moveTo(0, 40);
  ctx.lineTo(128, 40);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
