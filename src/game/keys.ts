import {
  IN_BACK, IN_BOAST, IN_DIVE, IN_DROP, IN_FORWARD, IN_KILL, IN_LEFT, IN_LOB, IN_LUNGE, IN_RBOAST, IN_RIGHT, IN_SWING,
  IN_VARIANT,
} from '../sim/input';
import type { InputSource } from './input';

/** Keys that count while held. */
export const HOLD_KEYS: Record<string, number> = {
  ArrowUp: IN_FORWARD,
  KeyW: IN_FORWARD,
  ArrowDown: IN_BACK,
  KeyS: IN_BACK,
  ArrowLeft: IN_LEFT,
  KeyA: IN_LEFT,
  ArrowRight: IN_RIGHT,
  KeyD: IN_RIGHT,
  ShiftLeft: IN_VARIANT,
  ShiftRight: IN_VARIANT,
};

/** Keys that send one press per key-down. */
export const PRESS_KEYS: Record<string, number> = {
  KeyJ: IN_SWING,
  KeyK: IN_DROP,
  KeyL: IN_LOB,
  KeyI: IN_KILL,
  KeyU: IN_BOAST,
  KeyO: IN_RBOAST,
  Space: IN_LUNGE,
};

/** A second lunge key-down within this many milliseconds sends a dive instead. */
export const DIVE_TAP_MS = 280;

/** Bits for a lunge-key press at `now`, given the time of the previous one. */
export function lungeTap(now: number, lastTap: number): number {
  return now - lastTap <= DIVE_TAP_MS ? IN_DIVE : IN_LUNGE;
}

/**
 * Keyboard state as input bits. Presses are latched until the next read so a tap shorter than one
 * simulation tick still reaches the simulation.
 */
export class Keyboard implements InputSource {
  private held = new Set<string>();
  private latched = 0;
  private lastLungeTap = -Infinity;
  private readonly onDown = (e: KeyboardEvent): void => {
    const hold = HOLD_KEYS[e.code];
    const press = PRESS_KEYS[e.code];
    if (hold === undefined && press === undefined) return;
    if (e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    if (press !== undefined && !e.repeat && !this.held.has(e.code)) {
      if (press === IN_LUNGE) {
        const bit = lungeTap(e.timeStamp, this.lastLungeTap);
        this.lastLungeTap = bit === IN_DIVE ? -Infinity : e.timeStamp;
        this.latched |= bit;
      } else {
        this.latched |= press;
      }
    }
    this.held.add(e.code);
  };
  private readonly onUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
  private readonly onBlur = (): void => {
    this.held.clear();
  };

  attach(): void {
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    window.addEventListener('blur', this.onBlur);
  }

  detach(): void {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    window.removeEventListener('blur', this.onBlur);
    this.held.clear();
    this.latched = 0;
  }

  /** Bits for one simulation tick. */
  read(): number {
    let bits = this.latched;
    for (const code of this.held) bits |= HOLD_KEYS[code] ?? 0;
    this.latched = 0;
    return bits;
  }
}
