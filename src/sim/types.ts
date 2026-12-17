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
export type RallyEndReason = 'tin' | 'out' | 'double' | 'notFront' | 'serveFault' | 'forfeit' | 'stroke';
export type Call = 'let' | 'stroke' | 'noLet';
/** blockedPath / swingSpace: what the striker was denied; onShotLine: stroke; cleared / unreachable: no let. */
export type DecisionReason = 'blockedPath' | 'swingSpace' | 'onShotLine' | 'cleared' | 'unreachable';

export interface Decision {
  call: Call;
  /** Player whose turn it was to hit. */
  striker: Side;
  reason: DecisionReason;
}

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
  /** Spin, roughly -1..1: top > 0 topspin, < 0 backspin; side > 0 curls toward +x. */
  spin: Spin;
  /** 0..1, rises with every hit; adds bounce. */
  heat: number;
}

export interface Spin {
  top: number;
  side: number;
}

export type AnimState =
  | 'idle' | 'run' | 'shuffle' | 'swing_fore' | 'swing_back'
  | 'lunge' | 'dive' | 'serve' | 'celebrate' | 'dejected';

export type Reach = 'normal' | 'lunge' | 'dive';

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
  /** Radians, 0 faces the front wall, positive turns toward +x. */
  facing: number;
  /** Ticks of skid left; no steering while > 0. */
  skid: number;
  /** How the current or last swing reached the ball. */
  reach: Reach;
  /** Ticks of lunge or dive recovery left. */
  recover: number;
  /** Swing is on the forehand (ball on the racket side when the swing started). */
  fore: boolean;
  /** The current swing is the serve. */
  serving: boolean;
  anim: AnimState;
  /** Ticks spent in `anim`. */
  animT: number;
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
  | { type: 'hit'; side: Side; shot: ShotType; offset: number; reach: Reach }
  | { type: 'wall'; wall: 'front' | 'left' | 'right' | 'back'; speed: number }
  | { type: 'floor'; x: number; z: number; speed: number }
  | { type: 'tin'; x: number; y: number }
  /** `side` hit the ball that touched the out line on `wall` at (x, y, z). */
  | { type: 'out'; wall: 'front' | 'left' | 'right' | 'back' | 'ceiling'; side: Side; x: number; y: number; z: number }
  | { type: 'rallyEnd'; winner: Side; reason: RallyEndReason }
  | { type: 'decision'; call: Call; striker: Side; reason: DecisionReason }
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
  /** Last referee call of the match, null until one is made. */
  decision: Decision | null;
  /** `shotsThisRally` value of the shot already judged, -1 when none. */
  judgedShot: number;
  /** Rallies replayed after a let. */
  lets: number;
  /** Practice counters. */
  practice: { hits: number; misses: number; streak: number; best: number };
  events: SimEvent[];
}
