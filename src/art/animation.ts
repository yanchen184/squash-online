export const PLAYER_STATES = [
  'idle',
  'run',
  'shuffle',
  'swing_fore',
  'swing_back',
  'lunge',
  'dive',
  'serve',
  'celebrate',
  'dejected',
] as const;
export type PlayerState = (typeof PLAYER_STATES)[number];

export const FACINGS = ['back', 'front', 'left', 'right'] as const;
export type Facing = (typeof FACINGS)[number];

export interface FrameRect {
  facing: Facing;
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StateSheet {
  file: string;
  frames: number;
  fps: number;
  loop: boolean;
  width: number;
  height: number;
  bytes: number;
  rects: FrameRect[];
}

export interface PlayerSheetTable {
  player: string;
  cellWidth: number;
  cellHeight: number;
  anchor: { x: number; y: number };
  /** 幀表自訂的每公尺像素數；null 時用預設值 */
  pixelsPerMeter?: number | null;
  facings: Facing[];
  states: Record<PlayerState, StateSheet>;
}

export interface AnimInput {
  state: PlayerState;
  facing: Facing;
  /** 球員水平速度（公尺／秒），只影響 run、shuffle 的播放速率 */
  speed: number;
  /** 進入此狀態後經過的秒數 */
  t: number;
}

export interface FrameSelection {
  state: PlayerState;
  facing: Facing;
  index: number;
  sheet: string;
  rect: FrameRect;
  sheetWidth: number;
  sheetHeight: number;
  finished: boolean;
}

/**
 * run、shuffle 以此速度（m/s）播放原始 fps。數值取自四位像素角色右向幀著地腳每輪後移距離 × fps / 幀數
 * （run 1.9～3.0、shuffle 0.84～1.07 m/s），讓腳步與移動速度一致、不滑步。
 */
export const REFERENCE_SPEED: Partial<Record<PlayerState, number>> = { run: 2.5, shuffle: 1 };
const MIN_RATE = 0.3;
const MAX_RATE = 1.6;

export function isPlayerState(value: unknown): value is PlayerState {
  return typeof value === 'string' && (PLAYER_STATES as readonly string[]).includes(value);
}

export function isFacing(value: unknown): value is Facing {
  return typeof value === 'string' && (FACINGS as readonly string[]).includes(value);
}

export function playbackRate(state: PlayerState, speed: number): number {
  const reference = REFERENCE_SPEED[state];
  if (reference === undefined) return 1;
  const safeSpeed = Number.isFinite(speed) ? Math.abs(speed) : 0;
  return Math.min(MAX_RATE, Math.max(MIN_RATE, safeSpeed / reference));
}

/** 一次性動作（揮拍、撲救等）完整播放一次所需秒數；循環動作回傳一輪秒數 */
export function stateDuration(table: PlayerSheetTable, state: PlayerState): number {
  const sheet = table.states[state];
  return sheet.frames / sheet.fps;
}

export function selectFrame(table: PlayerSheetTable, input: AnimInput): FrameSelection {
  if (!isPlayerState(input.state)) throw new Error(`未知的球員狀態：${String(input.state)}`);
  if (!isFacing(input.facing)) throw new Error(`未知的朝向：${String(input.facing)}`);
  const sheet = table.states[input.state];
  if (!sheet) throw new Error(`幀表缺少狀態：${input.state}`);

  const t = Number.isFinite(input.t) && input.t > 0 ? input.t : 0;
  const raw = Math.floor(t * sheet.fps * playbackRate(input.state, input.speed) + 1e-9);
  const finished = !sheet.loop && raw >= sheet.frames;
  const index = sheet.loop ? raw % sheet.frames : Math.min(raw, sheet.frames - 1);

  const rect = sheet.rects.find((r) => r.facing === input.facing && r.index === index);
  if (!rect) throw new Error(`幀表缺少 ${input.state}/${input.facing}/${index}`);
  return {
    state: input.state,
    facing: input.facing,
    index,
    sheet: sheet.file,
    rect,
    sheetWidth: sheet.width,
    sheetHeight: sheet.height,
    finished,
  };
}

/**
 * 由相機座標系的移動方向決定朝向：鏡頭在球員後方、望向前牆（-z）。
 * dx > 0 往畫面右、dz < 0 往前牆。幾乎不動時沿用 fallback。
 */
export function facingFromDirection(dx: number, dz: number, fallback: Facing = 'back'): Facing {
  if (Math.hypot(dx, dz) < 1e-3) return fallback;
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 'right' : 'left';
  return dz < 0 ? 'back' : 'front';
}
