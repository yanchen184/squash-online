import { FACINGS, type Facing, type PlayerSheetTable, type PlayerState, type StateSheet } from './animation';

/** 某狀態缺幀時依序嘗試的替代狀態（同一位球員自己的圖，最後一律退到 idle） */
export const STATE_FALLBACKS: Record<PlayerState, readonly PlayerState[]> = {
  idle: [],
  run: ['shuffle', 'idle'],
  shuffle: ['run', 'idle'],
  swing_fore: ['swing_back', 'idle'],
  swing_back: ['swing_fore', 'idle'],
  lunge: ['swing_fore', 'swing_back', 'shuffle', 'idle'],
  dive: ['lunge', 'swing_fore', 'swing_back', 'shuffle', 'idle'],
  serve: ['swing_fore', 'idle'],
  celebrate: ['idle'],
  dejected: ['idle'],
};

const MIRROR: Record<Facing, Facing | null> = { back: null, front: null, left: 'right', right: 'left' };

export interface ResolvedFrame {
  state: PlayerState;
  facing: Facing;
  /** true 表示借用左右相反的那一列並水平翻轉 */
  mirrored: boolean;
}

/** 幀表裡這個狀態、朝向是否有完整的幀矩形 */
export function hasFrames(table: PlayerSheetTable, state: PlayerState, facing: Facing): boolean {
  const sheet = table.states[state];
  if (!sheet) return false;
  let count = 0;
  for (const r of sheet.rects) if (r.facing === facing) count += 1;
  return count >= sheet.frames;
}

/** 幀表裡至少有一個朝向可畫的狀態 */
export function statesWithFrames(table: PlayerSheetTable): PlayerState[] {
  return (Object.keys(table.states) as PlayerState[]).filter((s) => FACINGS.some((f) => hasFrames(table, s, f)));
}

/**
 * 找出實際要畫的狀態與朝向。依序試：原狀態原朝向 → 原狀態左右鏡像 → 替代狀態（同樣先原朝向再鏡像）
 * → 任一可畫的組合。`ready` 可再排除貼圖尚未載入的狀態。全部不可畫時回傳 null。
 */
export function resolveFrame(
  table: PlayerSheetTable,
  state: PlayerState,
  facing: Facing,
  ready: (state: PlayerState) => boolean = () => true,
): ResolvedFrame | null {
  const usable = (s: PlayerState, f: Facing) => ready(s) && hasFrames(table, s, f);
  for (const s of [state, ...STATE_FALLBACKS[state]]) {
    if (usable(s, facing)) return { state: s, facing, mirrored: false };
    const mirror = MIRROR[facing];
    if (mirror && usable(s, mirror)) return { state: s, facing: mirror, mirrored: true };
  }
  for (const s of [state, ...STATE_FALLBACKS[state]]) {
    for (const f of FACINGS) if (usable(s, f)) return { state: s, facing: f, mirrored: false };
  }
  return null;
}

/** 這個狀態實際會畫的那張圖（不看貼圖載好沒）；整份幀表都畫不出來時回傳 null */
export function shownSheet(table: PlayerSheetTable, state: PlayerState, facing: Facing): { state: PlayerState; sheet: StateSheet } | null {
  const resolved = resolveFrame(table, state, facing);
  return resolved ? { state: resolved.state, sheet: table.states[resolved.state] } : null;
}
