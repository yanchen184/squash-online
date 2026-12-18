import { TICK_RATE } from '../sim/constants';
import { HOLD_KEYS } from './keys';
import { IN_DIRS, IN_LUNGE } from '../sim/input';
import type { MatchState, Side } from '../sim/types';
import type { InputSource } from './input';
import { landingOf, predictLanding, type AimPreview } from './aim';
import { myTurn, newPress, pressTick, type PressPlan } from './press';
import { PullTracker, pullKeyBit, pullLabel, shotFromPull, type Pull, type PullShot } from './pull';
import type { PullLog, PullRecord } from './pulllog';
import type { PullTune } from './pulltune';
import type { PullView } from './pullview';
import { arrived, clampSpot, steerBits, type Spot } from './steer';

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
  /** Predicted flight of the shot being pulled (wall point, arc, landing circle); null hides it. */
  setAimTarget(preview: AimPreview | null): void;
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
  readonly plan: PressPlan;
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
  readonly preview: AimPreview | null;
  /** Ticks the last release waited for the ball. */
  readonly waited: number;
  /** True while any finger or button is down on the court. */
  readonly touching: boolean;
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
  private preview: AimPreview | null = null;
  /** Shot of the pull being held, so the preview follows the player's run every tick. */
  private aimShot: PullShot | null = null;
  private previewCache: { s: MatchState; key: string; bits: number; buffer: number; target: Spot | null; spot: AimPreview | null } | null = null;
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
      preview: this.preview, waited: this.pending?.record.waited ?? 0, touching: this.fingers.size > 0,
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
    this.fire(shot, pull, this.previewOf(shot));
    return shot;
  }

  read(): number {
    const v = this.opts.view();
    if (!v) return 0;
    this.watch(v);
    this.refreshAim();
    const pl = v.s.players[v.me];
    if (this.press) return this.readPress(v);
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

  private readPress(v: SimpleView): number {
    const p = this.press!;
    const tick = pressTick(v.s, v.me, p.plan, this.target);
    this.press = tick.press ? { plan: tick.press, record: p.record } : null;
    if (tick.event === 'buffered') p.record.waited += 1;
    if (tick.event === 'fired') this.pending = { record: p.record, swung: true };
    if (tick.event === 'dropped') this.markDropped(p);
    return tick.bits;
  }

  private dropPress(): void {
    const p = this.press;
    this.press = null;
    if (p) this.markDropped(p);
  }

  private markDropped(p: Press): void {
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
    this.showPull(f, pull);
  };

  /** Draws the arrow, label and landing preview for the shot `pull` would play if released now. */
  private showPull(f: Finger, pull: Pull): void {
    const shot = this.shotOf(pull);
    const len = Math.hypot(pull.dx, pull.dy);
    const rad = (shot.angle * Math.PI) / 180;
    this.arrow.show(f.tracker.x0, f.tracker.y0, len * Math.sin(rad), -len * Math.cos(rad), this.opts.radius(), shot, f.tracker.points);
    this.cue(f, shot);
    this.aimShot = shot;
    this.preview = this.previewOf(shot);
    this.scene.setAimTarget(this.preview);
  }

  /**
   * While a pull is held still, the release speed decays to zero, so the shot is re-read from the clock (a flick that
   * stops turns from a kill into a drop); the preview is re-run on each new sim state: running grows the circle.
   */
  private refreshAim(): void {
    if (!this.aimShot || this.pullId === null) return;
    const f = this.fingers.get(this.pullId);
    if (f) {
      const pull = f.tracker.pull(performance.now());
      if (pullLabel(this.shotOf(pull)) !== pullLabel(this.aimShot)) {
        this.showPull(f, pull);
        return;
      }
    }
    const spot = this.previewOf(this.aimShot);
    if (spot === this.preview) return;
    this.preview = spot;
    this.scene.setAimTarget(spot);
  }

  /** One cue each time the pull climbs to a higher shot, a stronger one at a full pull. */
  private cue(f: Finger, shot: PullShot): void {
    const level = shot.length >= 0.999 ? 3 : shot.height === 'high' ? 2 : shot.height === 'mid' ? 1 : 0;
    if (level > f.level) this.opts.onCue?.(level === 3 ? 'full' : 'step');
    f.level = level;
  }

  /** Landing preview of `shot`, computed once per sim state, shot and run target (it runs the sim forward). */
  private previewOf(shot: PullShot): AimPreview | null {
    const v = this.opts.view();
    if (!v) return null;
    const c = this.previewCache;
    const buffer = this.bufferTicks();
    if (c && c.s === v.s && c.key === shot.key && c.bits === shot.bits && c.buffer === buffer && c.target === this.target) return c.spot;
    const spot = predictLanding(v.s, v.me, shot, buffer, this.target);
    this.previewCache = { s: v.s, key: shot.key, bits: shot.bits, buffer, target: this.target, spot };
    return spot;
  }

  private hideAim(fired: boolean): void {
    this.arrow.hide(fired);
    this.aimShot = null;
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

  private fire(shot: PullShot, pull: Pull, preview: AimPreview | null): void {
    if (this.press?.plan.waiting) this.dropPress();
    const record: PullRecord = {
      at: Date.now(), dx: Math.round(pull.dx), dy: Math.round(pull.dy), speed: Math.round(pull.speed), radius: this.opts.radius(),
      length: shot.length, power: shot.power, angle: shot.angle, snap: this.opts.snap(), key: shot.key, bits: shot.bits,
      waited: 0, result: 'pending', preview: preview && { x: preview.x, z: preview.z },
    };
    this.opts.log?.add(record);
    this.press = { plan: newPress(pullKeyBit(shot), shot.bits, this.bufferTicks()), record };
    this.lastShot = shot;
    this.shots += 1;
    this.hideAim(true);
  }
}
