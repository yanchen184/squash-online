import * as THREE from 'three';
import { type Facing, type PlayerState, playbackRate } from '../art/animation';
import { PLAYER_TABLES, type PlayerId } from '../art/assets';
import { PLAYER_KITS } from '../art/kits';
import { PlayerSprite } from '../art/playerSprite';
import type { PlayerAnimation } from '../sim/anim';
import { DIVE_RECOVER_TICKS, LUNGE_RECOVER_TICKS, SWING_SWEET, SWING_TICKS } from '../sim/constants';
import { PlayerModel, type PlayerRenderer } from './player';

const TICK_SECONDS = 1 / 60;
/** 揮拍、發球圖的擊球接觸幀（第 6～7 張之間，0 起算 5.5），對齊 sim 的 SWING_SWEET */
export const CONTACT_FRAME = 5.5;
/** 朝向切換的遲滯角度，避免在 45° 邊界來回跳 */
const FACING_HYSTERESIS = 0.17;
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

  constructor(player: PlayerId, shirt: number, onError: (error: unknown) => void) {
    this.greybox = new PlayerModel(shirt);
    this.sprite = new PlayerSprite(player, PLAYER_KITS[player].kits[0]!.id);
    this.sprite.onError = onError;
    this.sprite.sprite.visible = false;
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.42, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.scale.set(1, 0.55, 1);
    this.shadow.position.y = 0.008;
    this.shadow.visible = false;
    this.root.add(this.greybox.root, this.sprite.sprite, this.shadow);
    this.setCharacter(player);
  }

  /** 換角色：先載首批狀態，其餘背景載入 */
  setCharacter(player: PlayerId): void {
    const kit = PLAYER_KITS[player].kits[0]!.id;
    const { player: current, kitId } = this.sprite.look;
    if (this.sprite.last && current === player && kitId === kit) return;
    this.sprite
      .setLook(player, kit, FIRST_STATES)
      .then(() => this.sprite.preloadRest())
      .catch((error: unknown) => this.sprite.onError(error));
  }

  get character(): PlayerId {
    return this.sprite.look.player;
  }

  setShirt(color: number): void {
    this.greybox.setShirt(color);
  }

  pose(x: number, z: number, anim: PlayerAnimation, swingT: number): void {
    this.greybox.pose(0, 0, anim, swingT);
    this.root.position.set(x, 0, z);
    const state = anim.state as PlayerState;
    this.facing = facingFromAngle(anim.facing, this.facing);
    const table = PLAYER_TABLES[this.sprite.look.player];
    const sheet = table.states[state];
    let progress = oneShotProgress(state, anim.t, sheet.frames);
    if (progress === null) {
      const delta = state === this.lastState && anim.t >= this.lastTicks ? anim.t - this.lastTicks : anim.t;
      if (state !== this.lastState) this.cycles = 0;
      this.cycles += (delta * TICK_SECONDS * sheet.fps * playbackRate(state, anim.speed)) / sheet.frames;
      progress = this.cycles;
    }
    this.lastState = state;
    this.lastTicks = anim.t;
    const shown = this.sprite.show({ state, facing: this.facing, speed: anim.speed, t: anim.t * TICK_SECONDS }, progress);
    const ready = shown !== null || this.sprite.last !== null;
    this.sprite.sprite.visible = ready;
    this.shadow.visible = ready;
    this.greybox.root.visible = !ready;
  }

  /** 目前畫面上實際播放的狀態（可能是退回後的替代狀態） */
  get shownState(): PlayerState | null {
    return this.sprite.last?.state ?? null;
  }

  dispose(): void {
    this.sprite.dispose();
  }
}
