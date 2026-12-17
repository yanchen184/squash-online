import * as THREE from 'three';
import { buildCourt, type CourtScene as ArtCourtScene } from '../art/court/buildCourt';
import type { CourtThemeId } from '../art/court/themes';
import { CENTER_X } from '../sim/constants';
import type { SimEvent } from '../sim/types';

/** 美術球場在 sim 座標的位置：美術場地以 x=0 為中線，sim 以 CENTER_X 為中線 */
export const ART_ORIGIN_X = CENTER_X;

const FOG_NEAR = 14;
const FOG_FAR = 34;

export interface ArtFrame {
  /** 球在 sim 世界座標的位置 */
  ball: THREE.Vector3;
  ballVisible: boolean;
  /** 球速（m/s），決定殘影濃淡 */
  ballSpeed: number;
  /** 拖尾只在回合中畫；換發球、球被瞬移時清掉 */
  trail: boolean;
  resetTrail: boolean;
  /** 兩位球員在畫面上的位置（sim 世界座標） */
  players: readonly { x: number; z: number }[];
}

/**
 * 載入並掛上美術球場（分層場地、觀眾、牆痕、粒子、球與殘影），把 sim 事件轉成特效。
 * 球場在載入完成前不顯示；呼叫端在 ready 為 false 時繼續畫灰盒場地。
 */
export class ArtCourtLayer {
  readonly root = new THREE.Group();
  private court: ArtCourtScene | null = null;
  private requested: CourtThemeId | null = null;
  private time = 0;
  private readonly local = new THREE.Vector3();
  onError: (error: unknown) => void = (error) => console.error(error);
  /** 球場換好時呼叫，讓場景套用背景色與霧 */
  onReady: (court: ArtCourtScene) => void = () => {};

  constructor() {
    this.root.position.x = ART_ORIGIN_X;
  }

  get ready(): boolean {
    return this.court !== null && this.court.theme.id === this.requested;
  }

  get theme(): CourtThemeId | null {
    return this.court?.theme.id ?? null;
  }

  get current(): ArtCourtScene | null {
    return this.court;
  }

  /** 切換球場主題；同一主題重複呼叫不重載 */
  setTheme(id: CourtThemeId): void {
    if (this.requested === id) return;
    this.requested = id;
    buildCourt(id)
      .then((next) => {
        if (this.requested !== id) return;
        if (this.court) this.root.remove(this.court.group);
        // 鏡頭在後牆外，後牆不畫
        next.backWall.visible = false;
        this.court = next;
        this.root.add(next.group);
        this.onReady(next);
      })
      .catch((error: unknown) => {
        if (this.requested === id) this.requested = this.court?.theme.id ?? null;
        this.onError(error);
      });
  }

  applyFog(scene: THREE.Scene): void {
    if (!this.court) return;
    scene.background = new THREE.Color(this.court.theme.background);
    scene.fog = new THREE.Fog(this.court.theme.fog, FOG_NEAR, FOG_FAR);
  }

  private toLocal(x: number, y: number, z: number): THREE.Vector3 {
    return this.local.set(x - ART_ORIGIN_X, y, z);
  }

  /** 每幀更新動畫與球；events 為上一幀以來的 sim 事件 */
  update(dt: number, frame: ArtFrame, events: readonly SimEvent[]): void {
    const court = this.court;
    if (!court) return;
    this.time += dt;
    for (const e of events) this.react(court, frame, e);
    if (frame.resetTrail) court.trail.reset();
    const ball = this.toLocal(frame.ball.x, frame.ball.y, frame.ball.z);
    court.trail.update(ball, frame.trail ? frame.ballSpeed : 0);
    court.trail.group.visible = frame.ballVisible;
    court.update(this.time, dt);
  }

  private react(court: ArtCourtScene, frame: ArtFrame, e: SimEvent): void {
    const b = frame.ball;
    switch (e.type) {
      case 'hit': {
        const big = e.reach !== 'normal' || e.shot === 'drive';
        court.particles.spark(this.toLocal(b.x, b.y, b.z).clone(), big);
        if (e.reach !== 'normal') {
          const p = frame.players[e.side]!;
          court.particles.dust(this.toLocal(p.x, 0.05, p.z).clone(), e.reach === 'dive' ? 8 : 5);
          court.particles.sweat(this.toLocal(p.x, 1.5, p.z).clone(), e.reach === 'dive' ? 6 : 3);
          court.crowd.cheer(e.reach === 'dive' ? 0.7 : 0.4);
        }
        break;
      }
      case 'wall': {
        const hit = court.wallHit(this.toLocal(b.x, b.y, b.z).clone());
        if (hit) {
          court.wallMarks.add(hit.point, hit.normal);
          if (e.speed > 9) court.particles.spark(hit.point.clone().addScaledVector(hit.normal, 0.03), false);
        }
        break;
      }
      case 'floor':
        court.particles.dust(this.toLocal(e.x, 0.03, e.z).clone(), 2);
        break;
      case 'tin':
        court.crowd.cheer(0.35);
        break;
      case 'rallyEnd':
        court.crowd.cheer(0.75);
        break;
      case 'game':
      case 'match':
        court.crowd.cheer(1);
        break;
      default:
        break;
    }
  }
}
