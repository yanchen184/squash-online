/** Input bitmask shared by keyboard, AI, network. Directions are relative to a player facing the front wall. */
export const IN_FORWARD = 1;
export const IN_BACK = 2;
export const IN_LEFT = 4;
export const IN_RIGHT = 8;
export const IN_SWING = 16;
export const INPUT_MASK = 31;

export function sanitizeBits(bits: unknown): number {
  return typeof bits === 'number' && Number.isInteger(bits) ? bits & INPUT_MASK : 0;
}
