/** Minimum gap between two midgame ads. */
export const MIDGAME_GAP_MS = 180_000;
/** Minimum gap after any ad before a rewarded offer is shown. */
export const REWARDED_GAP_MS = 60_000;

export type RewardKind = 'replay' | 'double';

/**
 * Ad pacing: a midgame ad at most every 3 minutes, and a rewarded offer only when no ad ran in the
 * last minute, each kind at most once per match.
 */
export class AdPolicy {
  private lastAd: number;
  private offered = new Set<RewardKind>();

  /** `startedAt`: session start; the first midgame ad waits a full gap from it. */
  constructor(startedAt: number) {
    this.lastAd = startedAt;
  }

  newMatch(): void {
    this.offered = new Set();
  }

  canMidgame(now: number): boolean {
    return now - this.lastAd >= MIDGAME_GAP_MS;
  }

  canOffer(kind: RewardKind, now: number): boolean {
    return !this.offered.has(kind) && now - this.lastAd >= REWARDED_GAP_MS;
  }

  markOffered(kind: RewardKind): void {
    this.offered.add(kind);
  }

  /** Call when an ad finished playing, whatever its kind. */
  adShown(now: number): void {
    this.lastAd = now;
  }
}
