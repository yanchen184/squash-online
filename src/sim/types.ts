export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Side = 0 | 1;
export type ShotType = 'serve' | 'drive' | 'cross' | 'drop' | 'lob' | 'boast';
export type BoxSide = 'L' | 'R';
export type Phase = 'serve' | 'rally' | 'point' | 'gameover' | 'matchover' | 'feed';
export type Mode = 'match' | 'practice';
export type RallyEndReason = 'tin' | 'out' | 'double' | 'notFront' | 'serveFault' | 'forfeit';

export interface Ball {
  p: Vec3;
  v: Vec3;
  /** Player who last hit the ball, -1 before the first hit of a rally. */
  lastHitter: -1 | Side;
  /** True after a hit until the ball reaches the front wall. */
  needFront: boolean;
  /** Floor bounces since the ball last reached the front wall. */
  floorBounces: number;
  /** True while the current shot is a serve (until the receiver hits). */
  serve: boolean;
  /** Ball touched a side wall after the hit but before the front wall. */
  sideBeforeFront: boolean;
  shot: ShotType | null;
}

export interface Player {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Ticks since the swing started, -1 when idle. */
  swingT: number;
  cooldown: number;
  swingHit: boolean;
  prevBits: number;
  active: boolean;
}

export interface Score {
  points: [number, number];
  games: [number, number];
  server: Side;
  box: BoxSide;
  bestOf: 1 | 3;
  /** -1 while the match is running. */
  winner: -1 | Side;
}

export type SimEvent =
  | { type: 'hit'; side: Side; shot: ShotType; offset: number }
  | { type: 'wall'; wall: 'front' | 'left' | 'right' | 'back'; speed: number }
  | { type: 'floor'; x: number; z: number; speed: number }
  | { type: 'tin' }
  | { type: 'rallyEnd'; winner: Side; reason: RallyEndReason }
  | { type: 'game'; winner: Side }
  | { type: 'match'; winner: Side };

export interface RallyResult {
  winner: Side;
  reason: RallyEndReason;
  shots: number;
}

export interface MatchState {
  tick: number;
  mode: Mode;
  phase: Phase;
  /** Ticks spent in the current phase. */
  phaseT: number;
  rng: number;
  ball: Ball;
  players: [Player, Player];
  score: Score;
  shotsThisRally: number;
  lastRally: RallyResult | null;
  /** Practice counters. */
  practice: { hits: number; misses: number; streak: number; best: number };
  events: SimEvent[];
}
