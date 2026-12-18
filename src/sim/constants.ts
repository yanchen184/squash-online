/** Court and physics constants. Units: metres, seconds; one tick = 1/60 s. Court dimensions follow the international singles court. */

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

/** x: 0 = left side wall, COURT_W = right side wall (as seen facing the front wall). */
export const COURT_W = 6.4;
/** z: 0 = front wall, COURT_L = back wall. */
export const COURT_L = 9.75;
export const CENTER_X = COURT_W / 2;
/** Lower edge of the front wall out line. */
export const FRONT_OUT = 4.57;
/** Lower edge of the back wall out line; the side wall out line's lower edge runs straight from FRONT_OUT at the front wall to BACK_OUT at the back wall. */
export const BACK_OUT = 2.13;
/** Top edge of the tin; a ball touching the front wall at or below this is down. */
export const TIN = 0.48;
/** Top edge of the service line on the front wall. */
export const SERVICE_LINE = 1.78;
/** Short line distance from the front wall. */
export const SHORT_LINE = 5.44;
/** Width of every court line. */
export const LINE_W = 0.05;
/** Service boxes are BOX x BOX squares behind the short line against each side wall. */
export const BOX = 1.6;
/** Anything above this height is out. */
export const CEILING = 6.5;

export const BALL_RADIUS = 0.07;
/** Gravity is lower than real so the ball reads clearly on screen. */
export const GRAVITY = 7.2;
export const AIR_DRAG = 0.08;
export const SUBSTEPS = 2;
export const FRONT_RESTITUTION = 0.74;
export const SIDE_RESTITUTION = 0.62;
export const BACK_RESTITUTION = 0.58;
export const FLOOR_RESTITUTION = 0.6;
export const WALL_FRICTION = 0.9;
export const FLOOR_FRICTION = 0.85;

export const PLAYER_RADIUS = 0.34;
export const PLAYER_SPEED = 3.7;
export const PLAYER_ACCEL = 0.22;
/** Horizontal distance from a player's centre within which the racket can reach the ball. */
export const REACH = 1.05;
export const REACH_MIN_Y = 0.05;
export const REACH_MAX_Y = 1.95;

/** A swing lasts SWING_TICKS; contact is possible from SWING_ACTIVE_FROM to SWING_ACTIVE_TO; SWING_SWEET is the ideal contact tick. */
export const SWING_TICKS = 22;
export const SWING_ACTIVE_FROM = 2;
export const SWING_ACTIVE_TO = 17;
export const SWING_SWEET = 9;
export const SWING_COOLDOWN = 6;

/** Pause after a rally ends before the next serve. */
export const POINT_PAUSE_TICKS = 90;
export const GAME_PAUSE_TICKS = 150;
/** The server serves automatically after this long so a match cannot stall. */
export const SERVE_TIMEOUT_TICKS = 8 * TICK_RATE;
/** Practice: delay before the feeder sends the next ball. */
export const FEED_DELAY_TICKS = 50;

export const POINTS_TO_WIN = 11;

/** Spin: Magnus acceleration per unit spin (m/s²). Positive topspin pushes the ball down. */
export const MAGNUS = 1.1;
/** Floor bounce: horizontal speed multiplier changes by this much per unit topspin (backspin is negative). */
export const SPIN_FLOOR = 0.22;
/** Wall bounce: along-wall speed added per unit sidespin (m/s). */
export const SPIN_WALL = 0.8;
/** Spin left after each contact with a wall or the floor. */
export const SPIN_DECAY = 0.55;
/** Heat added per hit; every restitution gains HEAT_BOUNCE × heat. */
export const HEAT_PER_HIT = 0.04;
export const HEAT_BOUNCE = 0.06;

/** Braking response per tick when no direction is held or the direction reverses. */
export const PLAYER_BRAKE = 0.3;
/** Releasing or reversing above this speed starts a skid of SKID_TICKS with SKID_BRAKE per tick and no steering. */
export const SKID_SPEED = 2.4;
export const SKID_TICKS = 8;
export const SKID_BRAKE = 0.12;
/** IN_GLIDE runs: the velocity heading turns at most this many radians per tick. */
export const GLIDE_TURN = 0.2;
/** IN_GLIDE runs: speed (m/s) kept through a sharp turn, capped by the run's own top speed. */
export const GLIDE_CORNER_SPEED = 2.2;
/** IN_GLIDE runs: below this speed (m/s) there is no heading to turn and the run starts like a key press. */
export const GLIDE_MIN_SPEED = 0.3;
/** Speed multiplier while a swing is in progress. */
export const SWING_MOVE_FACTOR = 0.55;

/** Lunge: extended reach, step toward the ball, then a slow recovery. */
export const LUNGE_REACH = 1.45;
export const LUNGE_MAX_Y = 1.6;
export const LUNGE_STEP = 0.35;
export const LUNGE_RECOVER_TICKS = 24;
export const LUNGE_RECOVER_SPEED = 0.4;
/** Dive: only for low balls, longest reach, the player is down and cannot move or swing while recovering. */
export const DIVE_REACH = 1.8;
export const DIVE_MAX_Y = 0.45;
export const DIVE_STEP = 0.6;
export const DIVE_RECOVER_TICKS = 60;

/** Facing turns at most this many radians per tick. */
export const TURN_RATE = 0.25;
/** Animation thresholds (m/s). */
export const RUN_SPEED = 1.6;
export const SHUFFLE_SPEED = 0.15;

/** Fastest launch a sweet-spot shot can get (m/s); mistimed shots are capped at this × their power. */
export const SHOT_MAX_SPEED = 21;

/** Sideways top speed as a fraction of PLAYER_SPEED; forward and back run at full speed. */
export const LATERAL_SPEED_FACTOR = 0.84;

/** Lunge / dive keys arm the extended reach for this many ticks. */
export const LUNGE_ARM_TICKS = 16;
export const DIVE_ARM_TICKS = 16;
/** Lunge key on the opponent's turn: move straight away from the striker for this many ticks at this speed. */
export const CLEAR_TICKS = 18;
export const CLEAR_MOVE_SPEED = 3.4;

/** Split step: a player who has been still for SETTLE_MIN ticks gets a first-step boost when the opponent strikes. */
export const SETTLE_SPEED = 0.5;
export const SETTLE_MIN = 6;
export const SETTLE_FULL = 24;
export const SPLIT_TICKS = 14;
/** Acceleration multiplier at full settle (linear from 1 at SETTLE_MIN). */
export const SPLIT_MAX_BOOST = 1.9;

/** Stamina of an all-round player (0..100); play styles scale the maximum, see STAMINA_STYLES in stamina.ts. */
export const STAMINA_MAX = 100;
/** Drain per tick at full lateral top speed during a rally; scales linearly with speed / that top speed, capped at 1.5×. */
export const STAMINA_RUN_DRAIN = 0.07;
/** Below this speed (m/s) a player counts as resting during a rally and regains STAMINA_RALLY_REGEN per tick. */
export const STAMINA_REST_SPEED = 0.6;
export const STAMINA_RALLY_REGEN = 0.03;
/** Resting within STAMINA_T_RADIUS of the T regains STAMINA_T_BONUS times faster. */
export const STAMINA_T_RADIUS = 1.2;
export const STAMINA_T_BONUS = 2;
/** Flat gain per tick between rallies (point pause and serve). */
export const STAMINA_REST_REGEN = 0.01;
/** Extra gain per tick between rallies, as a share of the missing stamina. */
export const STAMINA_REST_RECOVER = 0.0013;
/** Extra stamina when a new game starts. */
export const STAMINA_GAME_REGEN = 35;
export const STAMINA_LUNGE_COST = 5;
export const STAMINA_DIVE_COST = 12;
export const STAMINA_CLEAR_COST = 2;
export const STAMINA_COLLIDE_COST = 2;
/** Cost of one shot: heavy = kill, overhead or smash; light = drop, lob, boast, reverse boast; drives in between. */
export const STAMINA_HIT_HEAVY = 2.5;
export const STAMINA_HIT_MEDIUM = 1.2;
export const STAMINA_HIT_LIGHT = 0.5;
/** Below this, top speed, acceleration, braking and the perfect timing zone shrink linearly down to the *_AT_ZERO factors. */
export const STAMINA_LOW = 50;
export const STAMINA_SPEED_AT_ZERO = 0.6;
export const STAMINA_ACCEL_AT_ZERO = 0.55;
export const STAMINA_WINDOW_AT_ZERO = 0.6;
/** Below this the stamina bar turns red. */
export const STAMINA_TIRED = 20;
/** Below this the return is one quality level looser. */
export const STAMINA_SPENT = 15;

/** Momentum (0..100) spent on variants. */
export const MOMENTUM_MAX = 100;
export const MOMENTUM_PERFECT = 8;
export const MOMENTUM_GOOD = 3;
/** Each shot after LONG_RALLY_FROM in a rally adds MOMENTUM_RALLY to its striker. */
export const LONG_RALLY_FROM = 8;
export const MOMENTUM_RALLY = 2;
/** Winning a rally of at least LONG_RALLY_WIN shots. */
export const LONG_RALLY_WIN = 10;
export const MOMENTUM_RALLY_WIN = 12;

/** Player collision: closing speed (m/s) above which it is a hard collision. */
export const COLLIDE_HARD_SPEED = 1.6;
export const COLLIDE_HARD_FACTOR = 0.4;
export const COLLIDE_BRUSH_FACTOR = 0.92;
