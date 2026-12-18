import { PLAYER_SPEED, RUN_SPEED } from '../../src/sim/constants';
import { describe, expect, it } from 'vitest';
import {
  FACINGS,
  PLAYER_STATES,
  type PlayerSheetTable,
  type PlayerState,
  facingFromDirection,
  playbackRate,
  REFERENCE_SPEED,
  selectFrame,
} from '../../src/art/animation';
import kai from '../../assets/art/players/kai.json';
import mira from '../../assets/art/players/mira.json';

const tables = [kai, mira] as unknown as PlayerSheetTable[];
const kaiTable = tables[0];

describe('幀表', () => {
  const FULL = [0, 1, 2, 3, 4, 5, 6, 7];

  it('kai 涵蓋 10 個狀態 × 4 朝向 × 8 幀', () => {
    for (const state of PLAYER_STATES) {
      for (const facing of FACINGS) {
        const rects = kaiTable.states[state].rects.filter((r) => r.facing === facing);
        expect(rects.map((r) => r.index), `${state}/${facing}`).toEqual(FULL);
      }
    }
  });

  it('mira 的 idle 四朝向齊全', () => {
    const miraTable = tables[1];
    for (const facing of FACINGS) {
      const idle = miraTable.states.idle.rects.filter((r) => r.facing === facing);
      expect(idle.map((r) => r.index), `idle/${facing}`).toEqual(FULL);
    }
  });

  it.each(tables.map((t) => [t.player, t] as const))('%s 每個狀態都有 8 幀規格且框在圖內', (_name, table) => {
    for (const state of PLAYER_STATES) {
      const sheet = table.states[state];
      expect(sheet, state).toBeDefined();
      expect(sheet.frames).toBe(8);
      for (const facing of FACINGS) {
        const rects = sheet.rects.filter((r) => r.facing === facing);
        expect([0, 8], `${state}/${facing}`).toContain(rects.length);
        if (rects.length > 0) expect(rects.map((r) => r.index), `${state}/${facing}`).toEqual(FULL);
        for (const r of rects) {
          expect(r.x + r.w).toBeLessThanOrEqual(sheet.width);
          expect(r.y + r.h).toBeLessThanOrEqual(sheet.height);
        }
      }
    }
  });
});

describe('selectFrame', () => {
  it('循環動作依 fps 前進並回繞', () => {
    const fps = kaiTable.states.idle.fps;
    expect(selectFrame(kaiTable, { state: 'idle', facing: 'back', speed: 0, t: 0 }).index).toBe(0);
    expect(selectFrame(kaiTable, { state: 'idle', facing: 'back', speed: 0, t: 3 / fps }).index).toBe(3);
    expect(selectFrame(kaiTable, { state: 'idle', facing: 'back', speed: 0, t: 9 / fps }).index).toBe(1);
  });

  it('一次性動作停在最後一幀並標記 finished', () => {
    const fps = kaiTable.states.swing_fore.fps;
    const mid = selectFrame(kaiTable, { state: 'swing_fore', facing: 'right', speed: 0, t: 5 / fps });
    expect(mid.index).toBe(5);
    expect(mid.finished).toBe(false);
    const end = selectFrame(kaiTable, { state: 'swing_fore', facing: 'right', speed: 0, t: 20 / fps });
    expect(end.index).toBe(7);
    expect(end.finished).toBe(true);
  });

  it('回傳的矩形位於對應朝向那一列', () => {
    const sel = selectFrame(kaiTable, { state: 'run', facing: 'left', speed: 5, t: 0.2 });
    expect(sel.rect.facing).toBe('left');
    expect(sel.rect.y).toBe(FACINGS.indexOf('left') * kaiTable.cellHeight);
    expect(sel.rect.x).toBe(sel.index * kaiTable.cellWidth);
  });

  it('跑速越快播放越快，且有上下限', () => {
    expect(playbackRate('run', REFERENCE_SPEED.run!)).toBe(1);
    expect(playbackRate('run', 100)).toBe(1.6);
    expect(playbackRate('run', 0)).toBe(0.3);
    expect(playbackRate('idle', 100)).toBe(1);
    expect(playbackRate('run', Number.NaN)).toBe(0.3);
  });

  it('跑步到極速、側移到跑步門檻之間，播放速率與移動速度成正比（腳不滑步）', () => {
    for (const v of [RUN_SPEED, 2.5, PLAYER_SPEED]) expect(playbackRate('run', v)).toBeCloseTo(v / REFERENCE_SPEED.run!);
    for (const v of [0.4, 1, RUN_SPEED]) expect(playbackRate('shuffle', v)).toBeCloseTo(v / REFERENCE_SPEED.shuffle!);
  });

  it('負數或非數值的 t 視為 0', () => {
    expect(selectFrame(kaiTable, { state: 'idle', facing: 'front', speed: 0, t: -3 }).index).toBe(0);
    expect(selectFrame(kaiTable, { state: 'idle', facing: 'front', speed: 0, t: Number.NaN }).index).toBe(0);
  });

  it('未知狀態或朝向丟錯', () => {
    expect(() => selectFrame(kaiTable, { state: 'jump' as PlayerState, facing: 'back', speed: 0, t: 0 })).toThrow('未知的球員狀態');
    expect(() => selectFrame(kaiTable, { state: 'idle', facing: 'up' as never, speed: 0, t: 0 })).toThrow('未知的朝向');
  });
});

describe('facingFromDirection', () => {
  it('依移動方向決定朝向', () => {
    expect(facingFromDirection(0, -1)).toBe('back');
    expect(facingFromDirection(0, 1)).toBe('front');
    expect(facingFromDirection(1, 0.2)).toBe('right');
    expect(facingFromDirection(-1, 0.2)).toBe('left');
    expect(facingFromDirection(0, 0, 'front')).toBe('front');
  });
});
