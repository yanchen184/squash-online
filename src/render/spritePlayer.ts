import * as THREE from 'three';
import { type Facing, type PlayerState, playbackRate } from '../art/animation';
import { PLAYER_TABLES, spriteFor } from '../art/assets';
import { shownSheet } from '../art/fallback';
import { kitSpecOf } from '../art/kits';
import { PlayerSprite } from '../art/playerSprite';
import type { PlayerAnimation } from '../sim/anim';
import { DIVE_RECOVER_TICKS, LUNGE_RECOVER_TICKS, SWING_SWEET, SWING_TICKS } from '../sim/constants';
import { NEUTRAL, swingProgress } from './motion';
import { snapOnRender } from './pixelSnap';
import { PlayerModel, type PlayerMotion, type PlayerRenderer } from './player';

export const DEFAULT_TRAIL = 0xbfe3ff;

const TICK_SECONDS = 1 / 60;
/** 揮拍、發球圖的擊球接觸幀（第 6～7 張之間，0 起算 5.5），對齊 sim 的 SWING_SWEET */
export const CONTACT_FRAME = 5.5;
/** 朝向切換的遲滯角度，避免在 45° 邊界來回跳 */
const FACING_HYSTERESIS = 0.17;
/** 殘影張數與間隔（幀） */
const GHOSTS = 3;
const GHOST_GAP = 2;
/** 準備姿勢門檻：球靠近程度超過 READY_POSE 擺出引拍第一張，降到 READY_RELEASE 以下才放回 */
const READY_POSE = 0.55;
const READY_RELEASE = 0.45;
/** 步態狀態之間切換時沿用目前相位，不從第一張重播 */
const GAIT_STATES: ReadonlySet<PlayerState> = new Set(['idle', 'run', 'shuffle']);
/** 首批載入、開打就會用到的狀態；其餘在背景載入，載好前先用替代狀態 */
export const FIRST_STATES: readonly PlayerState[] = ['idle', 'run', 'shuffle'];

const SECTORS: readonly { facing: Facing; center: number }[] = [
  { facing: 'back', center: 0 },
  { facing: 'right', center: Math.PI / 2 },
  { facing: 'front', center: Math.PI },
  { facing: 'left', center: -Math.PI / 2 },
];

function angleDiff(a: number, b: number): number {
  const d = (((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI);
  return d - Math.PI;
}

/**
 * sim 朝向（弧度，0 面向前牆，正值轉向 +x）→ 圖檔朝向。鏡頭在後方望向前牆，
 * 所以面向前牆是看到背面（back），轉向 +x 是畫面右（right）。超出 prev 扇形邊界 hysteresis 以上才換。
 */
export function facingFromAngle(angle: number, prev: Facing | null = null, hysteresis = FACING_HYSTERESIS): Facing {
  const nearest = SECTORS.reduce((best, s) => (Math.abs(angleDiff(angle, s.center)) < Math.abs(angleDiff(angle, best.center)) ? s : best));
  if (prev === null || prev === nearest.facing) return nearest.facing;
  const current = SECTORS.find((s) => s.facing === prev)!;
  return Math.abs(angleDiff(angle, current.center)) <= Math.PI / 4 + hysteresis ? prev : nearest.facing;
}

/**
 * 單次動作的播放進度（整段長度的倍數，0～1）。揮拍與發球分兩段：起拍到 SWING_SWEET 播到接觸幀，
 * 之後到 SWING_TICKS 播完收拍；撲救、跨步拉到 sim 的恢復時間。循環動作回傳 null。
 */
export function oneShotProgress(state: PlayerState, ticks: number, frames: number): number | null {
  const t = Math.max(0, ticks);
  const end = (frames - 0.001) / frames;
  if (state === 'swing_fore' || state === 'swing_back' || state === 'serve') {
    const f = t < SWING_SWEET ? (t / SWING_SWEET) * CONTACT_FRAME : CONTACT_FRAME + ((t - SWING_SWEET) / (SWING_TICKS - SWING_SWEET)) * (frames - CONTACT_FRAME);
    return Math.min(end, f / frames);
  }
  if (state === 'lunge') return Math.min(end, t / LUNGE_RECOVER_TICKS);
  if (state === 'dive') return Math.min(end, t / DIVE_RECOVER_TICKS);
  return null;
}

/** 循環動作換狀態時的起始進度：步態之間保留小數相位，其餘從頭播 */
export function continuePhase(from: PlayerState | null, to: PlayerState, cycles: number): number {
  if (from === null || !GAIT_STATES.has(from) || !GAIT_STATES.has(to)) return 0;
  return cycles - Math.floor(cycles);
}

/**
 * 用美術 sprite sheet 畫球員。貼圖載好之前（或載入失敗時）顯示灰盒球員，確保場上一定看得到人。
 */
export class SpritePlayer implements PlayerRenderer {
  readonly root = new THREE.Group();
  readonly sprite: PlayerSprite;
  private readonly greybox: PlayerModel;
  private readonly shadow: THREE.Mesh;
  private facing: Facing | null = null;
  private cycles = 0;
  private lastState: PlayerState | null = null;
  private lastTicks = 0;
  private readyHeld = false;
  private readonly ghosts: THREE.Sprite[] = [];
  private readonly trace: { x: number; y: number; tilt: number; sx: number; sy: number }[] = [];

  private characterId: string;

  /** character 是名冊 id；還沒交幀表的角色先用替代幀表（見 assets.spriteFor） */
  constructor(character: string, shirt: number, onError: (error: unknown) => void) {
    this.greybox = new PlayerModel(shirt);
    this.characterId = character;
    const sheet = spriteFor(character);
    this.sprite = new PlayerSprite(sheet, kitSpecOf(sheet).kits[0]!.id);
    this.sprite.onError = onError;
    this.sprite.sprite.visible = false;
    this.sprite.sprite.onBeforeRender = (renderer, _scene, camera, _geometry, _material, _group) =>
      snapOnRender(renderer, this.sprite.sprite, camera);
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.scale.set(1, 0.55, 1);
    this.shadow.position.y = 0.008;
    this.shadow.visible = false;
    this.root.add(this.greybox.root, this.sprite.sprite, this.shadow);
    for (let i = 0; i < GHOSTS; i++) {
      const ghost = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false, color: DEFAULT_TRAIL }));
      ghost.visible = false;
      ghost.renderOrder = -1;
      this.ghosts.push(ghost);
      this.root.add(ghost);
    }
    this.setCharacter(character);
  }

  /** 換角色：先載首批狀態，其餘背景載入 */
  setCharacter(character: string): void {
    this.characterId = character;
    const player = spriteFor(character);
    const kit = kitSpecOf(player).kits[0]!.id;
    const { player: current, kitId } = this.sprite.look;
    if (this.sprite.last && current === player && kitId === kit) return;
    this.sprite
      .setLook(player, kit, FIRST_STATES)
      .then(() => this.sprite.preloadRest())
      .catch((error: unknown) => this.sprite.onError(error));
  }

  /** 名冊角色 id */
  get character(): string {
    return this.characterId;
  }

  setShirt(color: number): void {
    this.greybox.setShirt(color);
  }

  pose(x: number, z: number, anim: PlayerAnimation, swingT: number, motion?: PlayerMotion): void {
    this.greybox.pose(0, 0, anim, swingT);
    this.root.position.set(x, 0, z);
    const transform = motion?.transform ?? NEUTRAL;
    let state = anim.state as PlayerState;
    let ticks = anim.t;
    this.readyHeld = transform.ready >= (this.readyHeld ? READY_RELEASE : READY_POSE);
    if (motion && this.readyHeld && (state === 'idle' || state === 'shuffle')) {
      state = motion.hand > 0 ? 'swing_fore' : 'swing_back';
      ticks = -1;
    }
    this.facing = facingFromAngle(anim.facing, this.facing);
    const table = PLAYER_TABLES[this.sprite.look.player];
    const sheet = shownSheet(table, state, this.facing)?.sheet;
    if (!sheet) {
      this.showGreybox();
      return;
    }
    let progress: number | null;
    if (ticks < 0) progress = 0.04 + 0.08 * transform.ready;
    else if (motion && (state === 'swing_fore' || state === 'swing_back')) progress = swingProgress(motion.stroke, ticks, sheet.frames, CONTACT_FRAME);
    else progress = oneShotProgress(state, ticks, sheet.frames);
    if (progress === null) {
      const delta = state === this.lastState && anim.t >= this.lastTicks ? anim.t - this.lastTicks : anim.t;
      if (state !== this.lastState) this.cycles = continuePhase(this.lastState, state, this.cycles);
      this.cycles += (delta * TICK_SECONDS * sheet.fps * playbackRate(state, anim.speed) * transform.rate) / sheet.frames;
      progress = this.cycles;
    }
    this.lastState = state;
    this.lastTicks = anim.t;
    const shown = this.sprite.show({ state, facing: this.facing, speed: anim.speed, t: anim.t * TICK_SECONDS }, progress);
    this.sprite.setTransform(transform);
    const ready = shown !== null || this.sprite.last !== null;
    this.sprite.sprite.visible = ready;
    this.shadow.visible = ready;
    this.shadow.scale.set(1 + Math.abs(transform.dx) * 0.6, 0.55, 1);
    this.shadow.position.x = transform.dx * 0.5;
    this.greybox.root.visible = !ready;
    this.updateGhosts(ready ? transform.ghost : 0, x, transform);
  }

  /** 整份幀表都畫不出來時，場上改顯示灰盒球員 */
  private showGreybox(): void {
    this.sprite.sprite.visible = false;
    this.shadow.visible = false;
    this.greybox.root.visible = true;
    this.updateGhosts(0, this.root.position.x, NEUTRAL);
  }

  /** 揮拍殘影的色調 */
  setTrail(color: number): void {
    for (const g of this.ghosts) g.material.color.setHex(color);
  }

  private updateGhosts(strength: number, x: number, t: { dy: number; tilt: number; sx: number; sy: number; dx: number }): void {
    this.trace.unshift({ x: x + t.dx, y: t.dy, tilt: t.tilt, sx: t.sx, sy: t.sy });
    this.trace.length = Math.min(this.trace.length, GHOSTS * GHOST_GAP + 1);
    const main = this.sprite.sprite;
    this.ghosts.forEach((g, i) => {
      const past = this.trace[(i + 1) * GHOST_GAP];
      const on = strength > 0.05 && past !== undefined && this.sprite.map !== null;
      g.visible = on;
      if (!on || !past) return;
      const mat = g.material;
      if (mat.map !== this.sprite.map) {
        mat.map = this.sprite.map;
        mat.needsUpdate = true;
      }
      mat.opacity = strength * (0.45 - i * 0.12);
      mat.rotation = past.tilt;
      g.center.copy(main.center);
      g.scale.set((main.scale.x / Math.max(0.01, t.sx)) * past.sx, (main.scale.y / Math.max(0.01, t.sy)) * past.sy, 1);
      g.position.set(past.x - x, past.y, -0.02 * (i + 1));
    });
  }

  /** 目前畫面上實際播放的狀態（可能是退回後的替代狀態） */
  get shownState(): PlayerState | null {
    return this.sprite.last?.state ?? null;
  }

  /** 動畫邏輯要求的狀態（退回前） */
  get requestedState(): PlayerState | null {
    return this.sprite.last?.requested ?? null;
  }

  dispose(): void {
    this.sprite.dispose();
  }
}
