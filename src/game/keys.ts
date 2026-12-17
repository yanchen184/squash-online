import { IN_BACK, IN_FORWARD, IN_LEFT, IN_RIGHT, IN_SWING } from '../sim/input';
import type { InputSource } from './input';

const KEY_BITS: Record<string, number> = {
  ArrowUp: IN_FORWARD,
  KeyW: IN_FORWARD,
  ArrowDown: IN_BACK,
  KeyS: IN_BACK,
  ArrowLeft: IN_LEFT,
  KeyA: IN_LEFT,
  ArrowRight: IN_RIGHT,
  KeyD: IN_RIGHT,
  Space: IN_SWING,
  KeyJ: IN_SWING,
};

/**
 * Keyboard state as input bits. A swing press is latched until the next read so a tap shorter than one
 * simulation tick still reaches the simulation.
 */
export class Keyboard implements InputSource {
  private held = new Set<string>();
  private swingLatched = false;
  private readonly onDown = (e: KeyboardEvent): void => {
    const bit = KEY_BITS[e.code];
    if (bit === undefined) return;
    if (e.target instanceof HTMLInputElement) return;
    e.preventDefault();
    if (bit === IN_SWING && !this.held.has(e.code)) this.swingLatched = true;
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
    this.swingLatched = false;
  }

  /** Bits for one simulation tick. */
  read(): number {
    let bits = 0;
    for (const code of this.held) bits |= KEY_BITS[code] ?? 0;
    if (this.swingLatched) {
      bits |= IN_SWING;
      this.swingLatched = false;
    }
    return bits;
  }
}
