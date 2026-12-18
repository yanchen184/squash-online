import type { ShotType, Side, SimEvent } from '../sim/types';

export type ShotCounts = Readonly<Record<ShotType, number>>;

export interface MatchStats {
  /** Rallies that ended with a point (lets are replayed and not counted). */
  readonly rallies: number;
  /** Most hits in one rally, serve included. */
  readonly longest: number;
  /** Hits in the rally being played. */
  readonly current: number;
  /** Hits per shot type for each side. */
  readonly shots: readonly [ShotCounts, ShotCounts];
  readonly lets: number;
  readonly strokes: number;
  readonly noLets: number;
}

export const NO_SHOTS: ShotCounts = {
  serve: 0, drive: 0, cross: 0, drop: 0, lob: 0, kill: 0, boast: 0, rboast: 0, bwboast: 0, retrieve: 0,
};

export function emptyStats(): MatchStats {
  return { rallies: 0, longest: 0, current: 0, shots: [NO_SHOTS, NO_SHOTS], lets: 0, strokes: 0, noLets: 0 };
}

function addShot(shots: MatchStats['shots'], side: Side, shot: ShotType): MatchStats['shots'] {
  const mine = { ...shots[side], [shot]: shots[side][shot] + 1 };
  return side === 0 ? [mine, shots[1]] : [shots[0], mine];
}

/** Folds simulation events into the match statistics. Returns a new object; `stats` is unchanged. */
export function addEvents(stats: MatchStats, events: readonly SimEvent[]): MatchStats {
  let s = stats;
  for (const e of events) {
    if (e.type === 'hit') {
      s = { ...s, current: s.current + 1, shots: addShot(s.shots, e.side, e.shot) };
    } else if (e.type === 'rallyEnd') {
      s = { ...s, rallies: s.rallies + 1, longest: Math.max(s.longest, s.current), current: 0 };
    } else if (e.type === 'decision') {
      if (e.call === 'let') s = { ...s, lets: s.lets + 1, current: 0 };
      else if (e.call === 'stroke') s = { ...s, strokes: s.strokes + 1 };
      else s = { ...s, noLets: s.noLets + 1 };
    }
  }
  return s;
}

/** Hits of one side, serves excluded. */
export function rallyShots(stats: MatchStats, side: Side): number {
  const c = stats.shots[side];
  return c.drive + c.cross + c.drop + c.lob + c.kill + c.boast + c.rboast + c.bwboast + c.retrieve;
}
