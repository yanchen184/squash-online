import { MOMENTUM_MAX, SWING_SWEET, SWING_TICKS } from '../sim/constants';
import { IN_VARIANT, INPUT_MASK } from '../sim/input';
import type { MatchState, Side } from '../sim/types';
import { reachBits, ticksToContact } from './aim';
import { arrived, steerBits, type Spot } from './steer';

/** Ticks a released pull waits for the player to be ready to swing before it is dropped. */
export const PRESS_WAIT_TICKS = 12;
/** Ticks the pull's direction bits stay held after the press, covering the whole swing. */
export const HOLD_TICKS = SWING_TICKS + 2;

/** A released pull on its way to becoming a swing. */
export interface PressPlan {
  /** Shot-key bit pressed when the swing starts. */
  readonly key: number;
  /** Direction bits held through the swing. */
  readonly bits: number;
  /** True until the swing has started. */
  readonly waiting: boolean;
  /** Ticks left: of waiting for the player to be ready, or of holding the bits once swung. */
  readonly ticks: number;
  /** Ticks the swing may still be held back so it meets the ball at its sweet tick. */
  readonly buffer: number;
}

/** What one tick of a press did: held back by the buffer, started the swing, waited for the player, gave up, or held the bits. */
export type PressEvent = 'buffered' | 'fired' | 'waiting' | 'dropped' | 'holding';

export interface PressTick {
  /** Input bits for this tick. */
  readonly bits: number;
  /** The press on the next tick; null when it is over. */
  readonly press: PressPlan | null;
  readonly event: PressEvent;
}

export function newPress(key: number, bits: number, bufferTicks: number): PressPlan {
  return { key, bits, waiting: true, ticks: PRESS_WAIT_TICKS, buffer: bufferTicks };
}

/** True on the ticks a lunge or dive may be armed without turning into a clear-away: same rule as the sim's turn check. */
export function myTurn(s: MatchState, me: Side): boolean {
  return s.phase !== 'rally' || s.mode === 'practice' || s.ball.lastHitter !== me;
}

/** True while a swing started now would meet the ball before its sweet tick. */
export function swingEarly(s: MatchState, me: Side): boolean {
  if (s.phase !== 'rally' || !myTurn(s, me)) return false;
  const k = ticksToContact(s, me);
  return k < 0 || k > SWING_SWEET;
}

/** Direction bits that run the player to `target`; 0 without a target or once there. */
export function steerTo(s: MatchState, me: Side, target: Spot | null): number {
  const pl = s.players[me];
  return !target || arrived(pl, target) ? 0 : steerBits(pl, target);
}

/**
 * One tick of a released pull. While waiting, the swing is held back by the buffer when it would meet the ball early
 * (the player keeps running to `target`), starts as soon as the player is ready, and is dropped after PRESS_WAIT_TICKS.
 * Once swung, the direction and reach bits stay held for HOLD_TICKS.
 */
export function pressTick(s: MatchState, me: Side, p: PressPlan, target: Spot | null): PressTick {
  const pl = s.players[me];
  const ready = pl.swingT < 0 && pl.cooldown === 0;
  const reach = myTurn(s, me) ? reachBits(s, me) : 0;
  if (p.waiting) {
    if (ready && p.buffer > 0 && swingEarly(s, me)) {
      return { bits: steerTo(s, me, target), press: { ...p, buffer: p.buffer - 1 }, event: 'buffered' };
    }
    if (ready) {
      const variant = pl.momentum >= MOMENTUM_MAX ? IN_VARIANT : 0;
      return { bits: (p.key | p.bits | reach | variant) & INPUT_MASK, press: { ...p, waiting: false, ticks: HOLD_TICKS }, event: 'fired' };
    }
    const ticks = p.ticks - 1;
    return { bits: 0, press: ticks <= 0 ? null : { ...p, ticks }, event: ticks <= 0 ? 'dropped' : 'waiting' };
  }
  const ticks = p.ticks - 1;
  return { bits: (p.bits | reach) & INPUT_MASK, press: ticks <= 0 ? null : { ...p, ticks }, event: 'holding' };
}
