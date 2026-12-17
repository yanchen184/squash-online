import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS, lineupStyles, randomOpponent } from '../src/game/characters';
import { createMatch } from '../src/sim/match';
import { staminaMaxOf } from '../src/sim/stamina';

describe('角色名冊與打法', () => {
  it('四位角色對到四種打法：包柏速度、小白力量、吉米控球、達達全能', () => {
    expect(lineupStyles(['baobo', 'xiaobai'])).toEqual(['speed', 'power']);
    expect(lineupStyles(['jimmy', 'dada'])).toEqual(['control', 'allround']);
  });

  it('開局時兩邊球員的體力上限照選到的角色打法', () => {
    const m = createMatch({ mode: 'match', bestOf: 3, seed: 1, styles: lineupStyles(['xiaobai', 'baobo']) });
    expect(m.players.map((p) => p.style)).toEqual(['power', 'speed']);
    expect(m.players[0].stamina).toBe(staminaMaxOf('power'));
    expect(m.players[1].stamina).toBe(staminaMaxOf('speed'));
  });

  it('AI 對手不會跟自己同一位', () => {
    for (const mine of CHARACTER_IDS) {
      for (const r of [0, 0.34, 0.67, 0.999]) expect(randomOpponent(mine, () => r)).not.toBe(mine);
    }
  });
});
