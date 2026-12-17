/** Court and physics constants. Units: metres, seconds; one tick = 1/60 s. Court dimensions follow the international singles court. */

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

/** x: 0 = left side wall, COURT_W = right side wall (as seen facing the front wall). */
export const COURT_W = 6.4;
/** z: 0 = front wall, COURT_L = back wall. */
export const COURT_L = 9.75;
export const CENTER_X = COURT_W / 2;
/** Front wall out line height. */
export const FRONT_OUT = 4.57;
/** Back wall out line height; the side wall out line runs straight from FRONT_OUT to BACK_OUT. */
export const BACK_OUT = 2.13;
/** Top of the tin; a ball hitting the front wall below this is down. */
export const TIN = 0.48;
/** Service line on the front wall. */
export const SERVICE_LINE = 1.78;
/** Short line distance from the front wall. */
export const SHORT_LINE = 5.49;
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
