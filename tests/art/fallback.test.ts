import { describe, expect, it } from 'vitest';
import { FACINGS, PLAYER_STATES, type PlayerSheetTable, type PlayerState } from '../../src/art/animation';
import { PLAYER_TABLES } from '../../src/art/assets';
import { hasFrames, resolveFrame, shownSheet, STATE_FALLBACKS, statesWithFrames } from '../../src/art/fallback';

/** 從 kai 的幀表做一份只保留指定 (狀態, 朝向) 的假幀表 */
function tableWith(keep: Partial<Record<PlayerState, readonly string[]>>): PlayerSheetTable {
  const base = PLAYER_TABLES.kai;
  const states = Object.fromEntries(
    PLAYER_STATES.map((s) => [s, { ...base.states[s], rects: base.states[s].rects.filter((r) => keep[s]?.includes(r.facing)) }]),
  ) as PlayerSheetTable['states'];
  return { ...base, player: 'test', states };
}

describe('缺幀退回', () => {
  it('Kai 每個狀態、朝向都有幀，退回結果就是原狀態原朝向', () => {
    for (const s of PLAYER_STATES)
      for (const f of FACINGS) expect(resolveFrame(PLAYER_TABLES.kai, s, f)).toEqual({ state: s, facing: f, mirrored: false });
  });

  it('沒有 dive 就用 lunge，沒有 lunge 就用正手揮拍', () => {
    const all = [...FACINGS];
    expect(resolveFrame(tableWith({ idle: all, lunge: all, swing_fore: all }), 'dive', 'front')).toEqual({ state: 'lunge', facing: 'front', mirrored: false });
    expect(resolveFrame(tableWith({ idle: all, swing_fore: all }), 'dive', 'front')).toEqual({ state: 'swing_fore', facing: 'front', mirrored: false });
  });

  it('左右缺一邊時鏡像另一邊，優先於換狀態', () => {
    expect(resolveFrame(tableWith({ idle: ['back'], swing_back: ['left'] }), 'swing_back', 'right')).toEqual({ state: 'swing_back', facing: 'left', mirrored: true });
  });

  it('原朝向在替代狀態裡有，就先換狀態而不是換朝向', () => {
    expect(resolveFrame(tableWith({ idle: ['front'], swing_back: ['back'], swing_fore: ['front'] }), 'swing_back', 'front')).toEqual({ state: 'swing_fore', facing: 'front', mirrored: false });
  });

  it('還沒載入的狀態跳過，先用已載入的替代', () => {
    const ready = (s: PlayerState) => s === 'idle';
    expect(resolveFrame(PLAYER_TABLES.kai, 'dive', 'left', ready)).toEqual({ state: 'idle', facing: 'left', mirrored: false });
  });

  it('什麼都畫不出來時回傳 null', () => {
    expect(resolveFrame(tableWith({}), 'idle', 'back')).toBeNull();
  });

  it('每條退回鏈最後都是 idle，且不含自己', () => {
    for (const s of PLAYER_STATES) {
      if (s === 'idle') continue;
      expect(STATE_FALLBACKS[s].at(-1)).toBe('idle');
      expect(STATE_FALLBACKS[s]).not.toContain(s);
    }
  });

  it('Mira 目前的素材：缺的動作退回她自己的圖，每個狀態、朝向都畫得出來', () => {
    const mira = PLAYER_TABLES.mira;
    for (const s of PLAYER_STATES)
      for (const f of FACINGS) {
        const r = resolveFrame(mira, s, f);
        expect(r, `${s}/${f}`).not.toBeNull();
        expect(hasFrames(mira, r!.state, r!.facing)).toBe(true);
      }
    expect(statesWithFrames(mira)).toEqual(expect.arrayContaining(['idle', 'run', 'shuffle', 'swing_fore']));
  });

  it('名冊每位角色的每個狀態、朝向都找得到要畫的圖', () => {
    for (const id of ['baobo', 'dada', 'jimmy', 'xiaobai'])
      for (const s of PLAYER_STATES)
        for (const f of FACINGS) {
          const shown = shownSheet(PLAYER_TABLES[id]!, s, f);
          expect(shown, id + '/' + s + '/' + f).not.toBeNull();
          expect(shown!.sheet.frames).toBeGreaterThan(0);
        }
  });

  it('狀態鍵整個缺的幀表退回 idle 那張圖，什麼都沒有時回傳 null', () => {
    const base = PLAYER_TABLES.kai;
    const idleOnly = { ...base, states: { idle: base.states.idle } as PlayerSheetTable['states'] };
    expect(shownSheet(idleOnly, 'dive', 'front')).toEqual({ state: 'idle', sheet: base.states.idle });
    expect(shownSheet({ ...base, states: {} as PlayerSheetTable['states'] }, 'idle', 'back')).toBeNull();
  });
});
