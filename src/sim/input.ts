/**
 * Input bitmask shared by keyboard, touch, AI and network. Directions are relative to a player facing the front wall.
 * One tick of input is one integer; every control maps to exactly one bit.
 */
export const IN_FORWARD = 1;
export const IN_BACK = 2;
export const IN_LEFT = 4;
export const IN_RIGHT = 8;
/** Drive key (also the default swing). */
export const IN_SWING = 16;
export const IN_DROP = 32;
export const IN_LOB = 64;
export const IN_KILL = 128;
export const IN_BOAST = 256;
export const IN_RBOAST = 512;
/** Held while a shot key is pressed: play the shot's variant (costs momentum). */
export const IN_VARIANT = 1024;
/** Lunge on your turn; clear away from the striker on the opponent's turn. */
export const IN_LUNGE = 2048;
/** Dive (keyboard sends it on a double tap of the lunge key). */
export const IN_DIVE = 4096;
/** Swipe wobble level 0..3 (two bits), held through the swing; widens the landing circle. */
export const IN_WOBBLE_SHIFT = 13;
export const IN_WOBBLE = 3 << IN_WOBBLE_SHIFT;
/** Auto-chase allowed this tick: the player runs slowly to the predicted contact point until they move or swing themselves. */
export const IN_AUTO = 32768;
/** Held with the direction bits while running to a tapped spot: turns curve at a capped rate instead of skidding. */
export const IN_GLIDE = 65536;
export const INPUT_MASK = 131071;

export const IN_DIRS = IN_FORWARD | IN_BACK | IN_LEFT | IN_RIGHT;
export const SHOT_KEYS = IN_SWING | IN_DROP | IN_LOB | IN_KILL | IN_BOAST | IN_RBOAST;
/** Bits that act on the press (rising edge) and must not be lost when inputs are dropped. */
export const EDGE_BITS = SHOT_KEYS | IN_LUNGE | IN_DIVE;

export type ShotKey = 'drive' | 'drop' | 'lob' | 'kill' | 'boast' | 'rboast';

/** One input action per control: what a key, a touch button or the AI presses. */
export type InputAction = 'up' | 'down' | 'left' | 'right' | ShotKey | 'variant' | 'lunge' | 'dive';

export const ACTION_BITS: Record<InputAction, number> = {
  up: IN_FORWARD,
  down: IN_BACK,
  left: IN_LEFT,
  right: IN_RIGHT,
  drive: IN_SWING,
  drop: IN_DROP,
  lob: IN_LOB,
  kill: IN_KILL,
  boast: IN_BOAST,
  rboast: IN_RBOAST,
  variant: IN_VARIANT,
  lunge: IN_LUNGE,
  dive: IN_DIVE,
};

export const SHOT_KEY_BITS: Record<ShotKey, number> = {
  drive: IN_SWING,
  drop: IN_DROP,
  lob: IN_LOB,
  kill: IN_KILL,
  boast: IN_BOAST,
  rboast: IN_RBOAST,
};

const KEY_ORDER: ShotKey[] = ['drive', 'drop', 'lob', 'kill', 'boast', 'rboast'];

/** Shot key whose press starts in `bits` (lowest bit wins when several are pressed together), or null. */
export function pressedShotKey(bits: number, prevBits: number): ShotKey | null {
  const rising = bits & ~prevBits & SHOT_KEYS;
  if (rising === 0) return null;
  for (const k of KEY_ORDER) if (rising & SHOT_KEY_BITS[k]) return k;
  return null;
}

export function pressed(bits: number, prevBits: number, bit: number): boolean {
  return (bits & bit) !== 0 && (prevBits & bit) === 0;
}

export function sanitizeBits(bits: unknown): number {
  return typeof bits === 'number' && Number.isInteger(bits) ? bits & INPUT_MASK : 0;
}
