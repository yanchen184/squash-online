import { MOMENTUM_MAX, SWING_SWEET, SWING_TICKS, TICK_RATE } from '../sim/constants';
import { HOLD_KEYS } from './keys';
import { IN_DIRS, IN_LUNGE, IN_VARIANT, INPUT_MASK } from '../sim/input';
import type { MatchState, Side } from '../sim/types';
import type { InputSource } from './input';
import { landingOf, predictLanding, reachBits, ticksToContact } from './aim';
import { PullTracker, pullKeyBit, shotFromPull, type Pull, type PullShot } from './pull';
import type { PullLog, PullRecord } from './pulllog';
import type { PullTune } from './pulltune';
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
  /** Predicted first bounce of the shot being pulled; null hides it. */
  setAimTarget(spot: Spot | null): void;
}

/** Pull feedback: 'step' when the pull crosses into a higher shot, 'full' when it reaches a full pull. */
export type PullCue = 'step' | 'full';

export interface SimpleOptions {
  /** Current match, read once per tick. */
  view(): SimpleView | null;
  /** True when this pointer type may tap to move (touch in simple mode, a mouse in any mode). */
  canTap(pointerType: string): boolean;
  /** True when pulls swing (simple mode). */
  canPull(): boolean;
  /** Pull radius in px: a pull this long is a full pull. */
  radius(): number;
  /** Feel settings, read on every pull. */
  tune(): PullTune;
  /** Aim-assist strength 0..1 for the current game. */
  snap(): number;
  /** Called on every press, e.g. to unlock audio. */
  onPress?(): void;
  /** Haptic and sound cue while pulling. */
  onCue?(cue: PullCue): void;
  /** Where released pulls and their outcomes are recorded. */
  log?: PullLog;
}

interface Press {
  readonly key: number;
  readonly bits: number;
  waiting: boolean;
  ticks: number;
  /** Ticks the swing may still be held back so it meets the ball at its sweet tick. */
  buffer: number;
  readonly record: PullRecord;
}

interface Finger {
  readonly tracker: PullTracker;
  readonly type: string;
  pulling: boolean;
  /** Highest cue level reached: 0 low, 1 mid, 2 high, 3 full. */
  level: number;
}

/** Tap state the e2e tests and the HUD read. */
export interface SimpleInfo {
  readonly target: Spot | null;
  readonly pulling: boolean;
  readonly lastShot: PullShot | null;
  readonly shots: number;
  /** Landing preview of the pull in progress. */
  readonly preview: Spot | null;
  /** Ticks the last release waited for the ball. */
  readonly waited: number;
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
  private preview: Spot | null = null;
  /** Record of the last swing, until the sim says how it went. */
  private pending: { record: PullRecord; swung: boolean } | null = null;
  private seenEvents: unknown = null;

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
    this.hideAim(false);
  }

  get info(): SimpleInfo {
    return {
      target: this.target, pulling: this.pullId !== null, lastShot: this.lastShot, shots: this.shots,
      preview: this.preview, waited: this.pending?.record.waited ?? 0,
    };
  }

  /** Runs the player to a court spot, as a tap on the floor does. */
  moveTo(spot: Spot): void {
    this.setTarget(clampSpot(spot));
  }

  private bufferTicks(): number {
    return Math.round((this.opts.tune().bufferMs / 1000) * TICK_RATE);
  }

  /** The shot a pull would play right now. */
  shotOf(pull: Pull): PullShot {
    return shotFromPull(pull, this.ballX(), this.opts.radius(), this.opts.tune(), this.opts.snap());
  }

  /** Releases a pull, as lifting the finger does; the swing starts on the next tick the player is ready. */
  release(pull: Pull): PullShot {
    const shot = this.shotOf(pull);
    const v = this.opts.view();
    const preview = v ? predictLanding(v.s, v.me, shot, this.bufferTicks(), this.target) : null;
    this.fire(shot, pull, preview);
    return shot;
  }

  read(): number {
    const v = this.opts.view();
    if (!v) return 0;
    this.watch(v);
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
    const reach = myTurn(v.s, v.me) ? reachBits(v.s, v.me) : 0;
    if (p.waiting) {
      if (ready && p.buffer > 0 && this.early(v)) {
        p.buffer -= 1;
        p.record.waited += 1;
        return this.steer(v);
      }
      if (ready) {
        p.waiting = false;
        p.ticks = HOLD_TICKS;
        this.pending = { record: p.record, swung: true };
        const variant = v.s.players[v.me].momentum >= MOMENTUM_MAX ? IN_VARIANT : 0;
        return (p.key | p.bits | reach | variant) & INPUT_MASK;
      }
      p.ticks -= 1;
      if (p.ticks <= 0) this.dropPress();
      return 0;
    }
    p.ticks -= 1;
    if (p.ticks <= 0) this.press = null;
    return (p.bits | reach) & INPUT_MASK;
  }

  /** True while a released swing would meet the ball before its sweet tick, so the swing is held back. */
  private early(v: SimpleView): boolean {
    if (v.s.phase !== 'rally' || !myTurn(v.s, v.me)) return false;
    const k = ticksToContact(v.s, v.me);
    return k < 0 || k > SWING_SWEET;
  }

  private steer(v: SimpleView): number {
    if (!this.target) return 0;
    const pl = v.s.players[v.me];
    return arrived(pl, this.target) ? 0 : steerBits(pl, this.target);
  }

  private dropPress(): void {
    const p = this.press;
    this.press = null;
    if (!p) return;
    p.record.result = 'dropped';
    this.opts.log?.save();
  }

  /** Fills in the outcome of the last swing from the sim's events. */
  private watch(v: SimpleView): void {
    if (this.seenEvents === v.s.events) return;
    this.seenEvents = v.s.events;
    const pending = this.pending;
    if (!pending) return;
    for (const e of v.s.events) {
      if (e.type === 'hit' && e.side === v.me) {
        const b = v.s.ball;
        pending.record.result = e.quality;
        pending.record.reach = e.reach;
        pending.record.landing = landingOf(b.p, b.v, b.spin, b.heat);
        this.pending = null;
        this.opts.log?.save();
        return;
      }
      if (e.type === 'rallyEnd') break;
    }
    const pl = v.s.players[v.me];
    if (pl.swingT < 0 && !this.press) {
      pending.record.result = 'whiff';
      this.pending = null;
      this.opts.log?.save();
    }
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
    this.fingers.set(e.pointerId, { tracker: new PullTracker(e.clientX, e.clientY, e.timeStamp), type: e.pointerType, pulling: false, level: 0 });
  };

  private readonly onMove = (e: PointerEvent): void => {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    f.tracker.add(e.clientX, e.clientY, e.timeStamp);
    if (!this.opts.canPull()) return;
    const pull = f.tracker.pull(e.timeStamp);
    const far = Math.hypot(pull.dx, pull.dy) >= this.opts.tune().deadPx;
    if (far && this.pullId === null) {
      f.pulling = true;
      this.pullId = e.pointerId;
    }
    if (this.pullId !== e.pointerId) return;
    if (!far) {
      this.hideAim(false);
      return;
    }
    const shot = this.shotOf(pull);
    const len = Math.hypot(pull.dx, pull.dy);
    const rad = (shot.angle * Math.PI) / 180;
    this.arrow.show(f.tracker.x0, f.tracker.y0, len * Math.sin(rad), -len * Math.cos(rad), this.opts.radius(), shot);
    this.cue(f, shot);
    const v = this.opts.view();
    this.preview = v ? predictLanding(v.s, v.me, shot, this.bufferTicks(), this.target) : null;
    this.scene.setAimTarget(this.preview);
  };

  /** One cue each time the pull climbs to a higher shot, a stronger one at a full pull. */
  private cue(f: Finger, shot: PullShot): void {
    const level = shot.length >= 0.999 ? 3 : shot.height === 'high' ? 2 : shot.height === 'mid' ? 1 : 0;
    if (level > f.level) this.opts.onCue?.(level === 3 ? 'full' : 'step');
    f.level = level;
  }

  private hideAim(fired: boolean): void {
    this.arrow.hide(fired);
    this.preview = null;
    this.scene.setAimTarget(null);
  }

  private readonly onUp = (e: PointerEvent): void => {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.fingers.delete(e.pointerId);
    f.tracker.add(e.clientX, e.clientY, e.timeStamp);
    const pull = f.tracker.pull(e.timeStamp);
    const far = Math.hypot(pull.dx, pull.dy) >= this.opts.tune().deadPx;
    if (this.pullId === e.pointerId) {
      this.pullId = null;
      if (far) this.fire(this.shotOf(pull), pull, this.preview);
      else this.hideAim(false);
      return;
    }
    if (!f.pulling && !far && this.opts.canTap(f.type)) this.tap(e.clientX, e.clientY);
  };

  private readonly onCancel = (e: PointerEvent): void => {
    this.fingers.delete(e.pointerId);
    if (this.pullId === e.pointerId) {
      this.pullId = null;
      this.hideAim(false);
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

  private fire(shot: PullShot, pull: Pull, preview: Spot | null): void {
    if (this.press?.waiting) this.dropPress();
    const record: PullRecord = {
      at: Date.now(), dx: Math.round(pull.dx), dy: Math.round(pull.dy), speed: Math.round(pull.speed), radius: this.opts.radius(),
      length: shot.length, power: shot.power, angle: shot.angle, snap: this.opts.snap(), key: shot.key, bits: shot.bits,
      waited: 0, result: 'pending', preview,
    };
    this.opts.log?.add(record);
    this.press = {
      key: pullKeyBit(shot), bits: shot.bits, waiting: true, ticks: PRESS_WAIT_TICKS,
      buffer: this.bufferTicks(), record,
    };
    this.lastShot = shot;
    this.shots += 1;
    this.hideAim(true);
  }
}
