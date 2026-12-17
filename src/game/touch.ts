import { ACTION_BITS, IN_DIVE, IN_FORWARD, IN_BACK, IN_LEFT, IN_LUNGE, IN_RIGHT, IN_VARIANT } from '../sim/input';
import type { InputSource } from './input';
import { lungeTap } from './keys';

/** Stick travel below this share of the radius reads as no direction. */
export const STICK_DEAD = 0.25;
/** An axis counts once its share of the radius passes this; 0.38 lets a 45° push press two directions. */
export const STICK_AXIS = 0.38;

/** `data-shot` values of the press buttons: the six shot keys and lunge (a second tap within the dive window dives). */
export type ShotButton = 'drive' | 'drop' | 'lob' | 'kill' | 'boast' | 'rboast' | 'lunge';

/** Input bit each press button sends for one tick. */
export const SHOT_BUTTON_BITS: Record<ShotButton, number> = {
  drive: ACTION_BITS.drive,
  drop: ACTION_BITS.drop,
  lob: ACTION_BITS.lob,
  kill: ACTION_BITS.kill,
  boast: ACTION_BITS.boast,
  rboast: ACTION_BITS.rboast,
  lunge: IN_LUNGE,
};

/** Direction bits for a stick offset in screen pixels; screen up is towards the front wall. */
export function stickBits(dx: number, dy: number, radius: number): number {
  const x = dx / radius;
  const y = dy / radius;
  if (Math.hypot(x, y) < STICK_DEAD) return 0;
  let bits = 0;
  if (y < -STICK_AXIS) bits |= IN_FORWARD;
  if (y > STICK_AXIS) bits |= IN_BACK;
  if (x < -STICK_AXIS) bits |= IN_LEFT;
  if (x > STICK_AXIS) bits |= IN_RIGHT;
  return bits;
}

/**
 * Touch input state without the DOM. A press is latched until the next read, like the keyboard; the stick gives
 * the direction (straight or cross, high or low) and the variant button counts while held.
 */
export class TouchPad {
  private stick = 0;
  private latched = 0;
  private variant = false;
  private lastLungeTap = -Infinity;

  setStick(bits: number): void {
    this.stick = bits;
  }

  /** `now` in milliseconds; only the lunge button uses it, to detect the double tap that dives. */
  press(button: ShotButton, now = 0): void {
    const bit = SHOT_BUTTON_BITS[button];
    if (bit === IN_LUNGE) {
      const sent = lungeTap(now, this.lastLungeTap);
      this.lastLungeTap = sent === IN_DIVE ? -Infinity : now;
      this.latched |= sent;
      return;
    }
    this.latched |= bit;
  }

  holdVariant(down: boolean): void {
    this.variant = down;
  }

  reset(): void {
    this.stick = 0;
    this.latched = 0;
    this.variant = false;
    this.lastLungeTap = -Infinity;
  }

  read(): number {
    const bits = this.stick | this.latched | (this.variant ? IN_VARIANT : 0);
    this.latched = 0;
    return bits;
  }
}

/** Floating virtual stick on the left and shot buttons on the right, built from `#touch` in index.html. */
export class TouchControls implements InputSource {
  private readonly pad = new TouchPad();
  private stickId: number | null = null;
  private origin = { x: 0, y: 0 };
  private attached = false;
  private readonly zone: HTMLElement;
  private readonly base: HTMLElement;
  private readonly knob: HTMLElement;

  constructor(root: HTMLElement, private readonly onPress: () => void) {
    this.zone = root.querySelector<HTMLElement>('.stick-zone')!;
    this.base = root.querySelector<HTMLElement>('.stick-base')!;
    this.knob = root.querySelector<HTMLElement>('.stick-knob')!;
    this.zone.addEventListener('pointerdown', (e) => this.stickDown(e));
    this.zone.addEventListener('pointermove', (e) => this.stickMove(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      this.zone.addEventListener(type, (e) => this.stickUp(e));
    }
    root.querySelectorAll<HTMLButtonElement>('[data-shot]').forEach((b) => {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!this.attached) return;
        this.onPress();
        this.pad.press(b.dataset.shot as ShotButton, e.timeStamp);
        b.classList.add('down');
        navigator.vibrate?.(8);
      });
      const up = (): void => b.classList.remove('down');
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    });
    const variant = root.querySelector<HTMLButtonElement>('[data-hold="variant"]');
    if (variant) {
      variant.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (!this.attached) return;
        this.onPress();
        variant.setPointerCapture?.(e.pointerId);
        this.pad.holdVariant(true);
        variant.classList.add('down');
      });
      const release = (): void => {
        this.pad.holdVariant(false);
        variant.classList.remove('down');
      };
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) variant.addEventListener(type, release);
    }
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private radius(): number {
    return this.base.offsetWidth / 2 || 56;
  }

  private stickDown(e: PointerEvent): void {
    if (!this.attached || this.stickId !== null) return;
    e.preventDefault();
    this.onPress();
    this.stickId = e.pointerId;
    this.zone.setPointerCapture?.(e.pointerId);
    const z = this.zone.getBoundingClientRect();
    this.origin = { x: e.clientX, y: e.clientY };
    this.base.style.left = `${e.clientX - z.left}px`;
    this.base.style.top = `${e.clientY - z.top}px`;
    this.base.classList.add('active');
    this.track(e);
  }

  private stickMove(e: PointerEvent): void {
    if (e.pointerId === this.stickId) this.track(e);
  }

  private track(e: PointerEvent): void {
    const r = this.radius();
    const dx = e.clientX - this.origin.x;
    const dy = e.clientY - this.origin.y;
    const len = Math.hypot(dx, dy);
    const k = len > r ? r / len : 1;
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    this.pad.setStick(stickBits(dx, dy, r));
  }

  private stickUp(e: PointerEvent): void {
    if (e.pointerId !== this.stickId) return;
    this.release();
  }

  private release(): void {
    this.stickId = null;
    this.pad.setStick(0);
    this.knob.style.transform = '';
    this.base.style.left = '';
    this.base.style.top = '';
    this.base.classList.remove('active');
  }

  attach(): void {
    this.attached = true;
  }

  detach(): void {
    this.attached = false;
    this.release();
    this.pad.reset();
  }

  read(): number {
    return this.pad.read();
  }
}
