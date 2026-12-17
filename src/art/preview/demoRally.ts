import * as THREE from 'three';
import { type Facing, type PlayerState, facingFromDirection } from '../animation';
import { COURT } from '../court/dimensions';
import type { CourtScene } from '../court/buildCourt';

/** 示範回合：球在擊球點、前牆、地板之間循環，觸發牆痕、火花、塵粒、汗滴、鏡頭震動與觀眾反應 */
const CYCLE = 2.4;
const HIT = new THREE.Vector3(0.7, 1.0, 6.6);
const WALL = new THREE.Vector3(-1.2, 2.6, 0);
const BOUNCE = new THREE.Vector3(-0.4, 0, 5.2);

function ballAt(phase: number, out: THREE.Vector3): void {
  if (phase < 0.35) {
    // 擊球點 → 前牆（直線，微上拋）
    const k = phase / 0.35;
    out.lerpVectors(HIT, WALL, k);
    out.y += Math.sin(k * Math.PI) * 0.6;
  } else if (phase < 0.7) {
    // 前牆 → 地板（拋物線）
    const k = (phase - 0.35) / 0.35;
    out.lerpVectors(WALL, BOUNCE, k);
    out.y = WALL.y * (1 - k) + Math.sin(k * Math.PI) * 1.1;
  } else {
    // 地板 → 回到擊球點
    const k = (phase - 0.7) / 0.3;
    out.lerpVectors(BOUNCE, HIT, k);
    out.y = Math.sin(k * Math.PI * 0.5) * HIT.y + Math.sin(k * Math.PI) * 0.4;
  }
}

export interface Opponent {
  state: PlayerState;
  facing: Facing;
  speed: number;
  t: number;
  position: THREE.Vector3;
}

export class DemoRally {
  private readonly ball = new THREE.Vector3();
  private readonly previous = new THREE.Vector3();
  private lastPhase = 0;
  private rally = 0;
  readonly opponent: Opponent = { state: 'idle', facing: 'back', speed: 0, t: 0, position: new THREE.Vector3(-1.4, 0, 4.4) };
  private target = new THREE.Vector3(-1.4, 0, 4.4);

  constructor(private readonly court: CourtScene) {}

  /** dt 秒；hard 為本回合是否重擊（觸發鏡頭震動） */
  update(time: number, dt: number): void {
    const phase = (time % CYCLE) / CYCLE;
    this.previous.copy(this.ball);
    ballAt(phase, this.ball);
    const speed = dt > 0 ? this.previous.distanceTo(this.ball) / dt : 0;
    this.court.trail.update(this.ball, speed);

    const crossed = (mark: number) => this.lastPhase < mark && phase >= mark;
    if (phase < this.lastPhase) this.rally += 1;
    if (crossed(0.35)) {
      const hard = this.rally % 3 === 2;
      const hit = this.court.wallHit(new THREE.Vector3(WALL.x, WALL.y, 0.05));
      if (hit) this.court.wallMarks.add(hit.point, hit.normal);
      this.court.particles.spark(new THREE.Vector3(WALL.x, WALL.y, 0.08), hard);
      if (hard) {
        this.court.shake.kick(0.7);
        this.court.crowd.cheer(1);
      }
    }
    if (crossed(0.7)) this.court.particles.dust(BOUNCE.clone().setY(0.03), 6);
    if (crossed(0.02)) this.court.particles.sweat(new THREE.Vector3(HIT.x - 0.3, 1.7, HIT.z + 0.1), 3);
    this.lastPhase = phase;

    this.moveOpponent(dt);
  }

  private moveOpponent(dt: number): void {
    const o = this.opponent;
    const delta = this.target.clone().sub(o.position);
    const distance = delta.length();
    if (distance < 0.05) {
      if (o.state !== 'idle') {
        o.state = 'idle';
        o.t = 0;
        o.facing = 'back';
      }
      o.speed = 0;
      if (o.t > 1.2) {
        // 在 T 區附近換位置
        this.target.set((Math.random() - 0.5) * (COURT.WIDTH - 1.6), 0, 3.6 + Math.random() * 3);
      }
    } else {
      const wide = Math.abs(delta.x) > Math.abs(delta.z);
      const nextState: PlayerState = wide && distance < 2 ? 'shuffle' : 'run';
      const maxSpeed = nextState === 'run' ? 5 : 2.5;
      if (o.state !== nextState) {
        o.state = nextState;
        o.t = 0;
      }
      o.speed = maxSpeed;
      o.facing = facingFromDirection(delta.x, delta.z, o.facing);
      o.position.addScaledVector(delta.normalize(), Math.min(distance, maxSpeed * dt));
    }
    o.t += dt;
  }
}
