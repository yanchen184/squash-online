import { MOMENTUM_MAX, SWING_TICKS } from '../sim/constants';
import { HOLD_KEYS } from './keys';
import { IN_DIRS, IN_DIVE, IN_LUNGE, IN_VARIANT, INPUT_MASK } from '../sim/input';
import type { MatchState, Side } from '../sim/types';
import type { InputSource } from './input';
import { PULL_MIN_PX, PullTracker, pullKeyBit, shotFromPull, type PullShot } from './pull';
import type { PullView } from './pullview';
import { arrived, clampSpot, steerBits, type Spot } from './steer';

/** Ticks a released pull waits for the player to be ready to swing before it is dropped. */
const PRESS_WAIT_TICKS = 12;
/** Ticks the pull's direction bits stay held after the press, covering the whole swing. */
const HOLD_TICKS = SWING_TICKS + 2;
/** On the opponent's turn the player steps out of the way by itself when standing this close to the opponent (m). */
const AUTO_CLEAR_DIST = 1.6;

/** The match as the local player sees it; null while no match runs. */
export interface SimpleView {
  readonly s: MatchState;
  readonly me: Side;
}

/** What the controls need from the 3D scene. */
export interface FloorScene {
  floorAt(clientX: number, clientY: number): Spot | null;
  setMoveTarget(spot: Spot | null): void;
}

export interface SimpleOptions {
  /** Current match, read once per tick. */
  view(): SimpleView | null;
  /** True when this pointer type may tap to move (touch in simple mode, a mouse in any mode). */
  canTap(pointerType: string): boolean;
  /** True when pulls swing (simple mode). */
  canPull(): boolean;
  /** Pull radius in px: a pull this long is a full pull. */
  radius(): number;
  /** Called on every press, e.g. to unlock audio. */
  onPress?(): void;
}

interface Press {
  readonly key: number;
  readonly bits: number;
  waiting: boolean;
  ticks: number;
}

interface Finger {
  readonly tracker: PullTracker;
  readonly type: string;
  pulling: boolean;
}

/** Tap state the e2e tests and the HUD read. */
export interface SimpleInfo {
  readonly target: Spot | null;
  readonly pulling: boolean;
  readonly lastShot: PullShot | null;
  readonly shots: number;
}

/** True on the ticks a lunge or dive may be armed without turning into a clear-away: same rule as the sim's turn check. */
function myTurn(s: MatchState, me: Side): boolean {
  return s.phase !== 'rally' || s.mode === 'practice' || s.ball.lastHitter !== me;
}

/**
 * Simple touch controls. A tap on the floor sets a spot the player runs to; a press dragged out and released
 * swings like a slingshot (`shotFromPull`). Everything becomes ordinary sim input bits, one value per tick:
 * the spot turns into direction bits, the pull into a shot-key press plus the direction bits held through the swing.
 * Lunge and dive bits ride along with the swing on the player's turn, so reach comes without a button.
 */
export class SimpleControls implements InputSource {
  private target: Spot | null = null;
  private press: Press | null = null;
  private readonly fingers = new Map<number, Finger>();
  private pullId: number | null = null;
  private lastShot: PullShot | null = null;
  private shots = 0;
  private clearedShot = -1;

  constructor(
    private readonly surface: HTMLElement,
    private readonly scene: FloorScene,
    private readonly arrow: PullView,
    private readonly opts: SimpleOptions,
  ) {}

  attach(): void {
    this.surface.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onCancel);
    window.addEventListener('keydown', this.onKey);
  }

  detach(): void {
    this.surface.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onCancel);
    window.removeEventListener('keydown', this.onKey);
    this.fingers.clear();
    this.pullId = null;
    this.press = null;
    this.setTarget(null);
    this.arrow.hide(false);
  }

  get info(): SimpleInfo {
    return { target: this.target, pulling: this.pullId !== null, lastShot: this.lastShot, shots: this.shots };
  }

  read(): number {
    const v = this.opts.view();
    if (!v) return 0;
    const pl = v.s.players[v.me];
    if (this.press) return this.readPress(v, pl.swingT < 0 && pl.cooldown === 0);
    if (this.shouldClear(v)) {
      this.clearedShot = v.s.shotsThisRally;
      return IN_LUNGE;
    }
    if (!this.target) return 0;
    if (arrived(pl, this.target)) {
      this.setTarget(null);
      return 0;
    }
    return steerBits(pl, this.target);
  }

  /** Once per opponent shot, when idle and standing in the opponent's way, press lunge so the sim's clear-away moves the player aside. */
  private shouldClear(v: SimpleView): boolean {
    const s = v.s;
    if (this.target || s.phase !== 'rally' || myTurn(s, v.me) || this.clearedShot === s.shotsThisRally) return false;
    const me = s.players[v.me];
    const them = s.players[v.me === 0 ? 1 : 0];
    return me.clearT === 0 && Math.hypot(me.x - them.x, me.z - them.z) <= AUTO_CLEAR_DIST;
  }

  private readPress(v: SimpleView, ready: boolean): number {
    const p = this.press!;
    const reach = myTurn(v.s, v.me) ? IN_LUNGE | IN_DIVE : 0;
    if (p.waiting) {
      if (ready) {
        p.waiting = false;
        p.ticks = HOLD_TICKS;
        const variant = v.s.players[v.me].momentum >= MOMENTUM_MAX ? IN_VARIANT : 0;
        return (p.key | p.bits | reach | variant) & INPUT_MASK;
      }
      p.ticks -= 1;
      if (p.ticks <= 0) this.press = null;
      return 0;
    }
    p.ticks -= 1;
    if (p.ticks <= 0) this.press = null;
    return (p.bits | reach) & INPUT_MASK;
  }

  private setTarget(spot: Spot | null): void {
    this.target = spot;
    this.scene.setMoveTarget(spot);
  }

  private readonly onDown = (e: PointerEvent): void => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!this.opts.canTap(e.pointerType) && !this.opts.canPull()) return;
    this.opts.onPress?.();
    e.preventDefault();
    this.fingers.set(e.pointerId, { tracker: new PullTracker(e.clientX, e.clientY, e.timeStamp), type: e.pointerType, pulling: false });
  };

  private readonly onMove = (e: PointerEvent): void => {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    f.tracker.add(e.clientX, e.clientY, e.timeStamp);
    if (!this.opts.canPull()) return;
    const pull = f.tracker.pull(e.timeStamp);
    const far = Math.hypot(pull.dx, pull.dy) >= PULL_MIN_PX;
    if (far && this.pullId === null) {
      f.pulling = true;
      this.pullId = e.pointerId;
    }
    if (this.pullId !== e.pointerId) return;
    if (!far) {
      this.arrow.hide(false);
      return;
    }
    const radius = this.opts.radius();
    this.arrow.show(f.tracker.x0, f.tracker.y0, pull.dx, pull.dy, radius, shotFromPull(pull, this.ballX(), radius));
  };

  private readonly onUp = (e: PointerEvent): void => {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    f.tracker.add(e.clientX, e.clientY, e.timeStamp);
    const pull = f.tracker.pull(e.timeStamp);
    const far = Math.hypot(pull.dx, pull.dy) >= PULL_MIN_PX;
    if (this.pullId === e.pointerId) {
      this.pullId = null;
      if (far) this.fire(shotFromPull(pull, this.ballX(), this.opts.radius()));
      else this.arrow.hide(false);
      return;
    }
    if (!f.pulling && !far && this.opts.canTap(f.type)) this.tap(e.clientX, e.clientY);
  };

  private readonly onCancel = (e: PointerEvent): void => {
    this.fingers.delete(e.pointerId);
    if (this.pullId === e.pointerId) {
      this.pullId = null;
      this.arrow.hide(false);
    }
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if ((HOLD_KEYS[e.code] ?? 0) & IN_DIRS) this.setTarget(null);
  };

  private ballX(): number {
    return this.opts.view()?.s.ball.p.x ?? 3.2;
  }

  private tap(clientX: number, clientY: number): void {
    const spot = this.scene.floorAt(clientX, clientY);
    if (spot) this.setTarget(clampSpot(spot));
  }

  private fire(shot: PullShot): void {
    this.press = { key: pullKeyBit(shot), bits: shot.bits, waiting: true, ticks: PRESS_WAIT_TICKS };
    this.lastShot = shot;
    this.shots += 1;
    this.arrow.hide(true);
  }
}
