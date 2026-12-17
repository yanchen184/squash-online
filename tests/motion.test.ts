import { describe, expect, it } from 'vitest';
import { actTiming, type FxModule } from 'pixelfx';
import { createMatch } from '../src/sim/match';
import { DIVE_RECOVER_TICKS, LUNGE_RECOVER_TICKS, SWING_SWEET, SWING_TICKS } from '../src/sim/constants';
import type { Player, SimEvent } from '../src/sim/types';
import {
  hitstopFrames, type LastHit, type MotionInput, motionOf, NEUTRAL, STROKES, type StrokeKind, strokeOf, swingProgress,
} from '../src/render/motion';
import { CHARACTER_IDS, CHARACTERS, isCharacterId, randomOpponent, STYLE_SCALES, styleOf } from '../src/game/characters';
import { EFFECTS, type EffectName, resolveEffect } from '../src/effects/catalog';
import { handOf, isNick, NICK_HEIGHT } from '../src/render/scene';

type Hit = Extract<SimEvent, { type: 'hit' }>;

function hit(over: Partial<Hit> = {}): Hit {
  return {
    type: 'hit', side: 0, shot: 'drive', offset: 0, reach: 'normal', quality: 'good', window: 4,
    variant: null, denied: false, volley: false, overhead: false, ...over,
  };
}

function player(over: Partial<Player> = {}): Player {
  return { ...createMatch({ mode: 'match', seed: 1, bestOf: 1 }).players[0], ...over };
}

function input(over: Partial<MotionInput> = {}): MotionInput {
  const p = over.player ?? player();
  return { player: p, prevPlayer: p, hand: 1, backView: true, last: null, incoming: 0, time: 0, style: 'allround', ...over };
}

function last(stroke: StrokeKind, over: Partial<LastHit> = {}): LastHit {
  return { stroke, quality: 'perfect', offset: 0, reach: 'normal', age: 3, ...over };
}

const KINDS = Object.keys(STROKES) as StrokeKind[];

const ACTS: Record<string, () => Promise<FxModule>> = {
  'melee/heavy-cleave': () => import('pixelfx/fx/melee/heavy-cleave'),
  'melee/sword-slash': () => import('pixelfx/fx/melee/sword-slash'),
  'melee/claw-swipe': () => import('pixelfx/fx/melee/claw-swipe'),
  'melee/spear-sweep': () => import('pixelfx/fx/melee/spear-sweep'),
  'melee/spin-slash': () => import('pixelfx/fx/melee/spin-slash'),
  'melee/double-slash': () => import('pixelfx/fx/melee/double-slash'),
  'moves/dash-strike': () => import('pixelfx/fx/moves/dash-strike'),
};

describe('stroke profiles', () => {
  it.each(KINDS)('%s 的 windup / freeze / recovery 取自 PixelFX act', async (kind) => {
    const p = STROKES[kind];
    const mod = await ACTS[p.act]();
    const t = actTiming(mod);
    expect(t).not.toBeNull();
    expect(p.windup).toBeCloseTo(t!.windup, 2);
    expect(p.recovery).toBeCloseTo(t!.recovery, 2);
    expect(p.freeze).toBeCloseTo(t!.hits[0].freeze, 2);
  });

  it('停格幀數：殺球最重、短球與截擊最輕，全部在 2～6', () => {
    for (const k of KINDS) expect(STROKES[k].hitstop).toBeGreaterThanOrEqual(2);
    for (const k of KINDS) expect(STROKES[k].hitstop).toBeLessThanOrEqual(6);
    expect(STROKES.kill.hitstop).toBe(6);
    expect(STROKES.drop.hitstop).toBe(2);
    expect(STROKES.volley.hitstop).toBe(2);
    expect(STROKES.kill.coil).toBeGreaterThan(STROKES.drop.coil);
    expect(STROKES.kill.follow).toBeGreaterThan(STROKES.drop.follow);
  });

  it('strokeOf：高壓優先於截擊，截擊優先於球路鍵', () => {
    expect(strokeOf('drop', { volley: true, overhead: true })).toBe('overhead');
    expect(strokeOf('drop', { volley: true, overhead: false })).toBe('volley');
    expect(strokeOf('lob', null)).toBe('lob');
  });

  it('hitstopFrames 依時機與撲救加減，夾在 2～6', () => {
    expect(hitstopFrames(hit({ quality: 'perfect' }), 'kill')).toBe(6);
    expect(hitstopFrames(hit({ quality: 'loose' }), 'kill')).toBe(5);
    expect(hitstopFrames(hit({ quality: 'perfect' }), 'drive')).toBe(5);
    expect(hitstopFrames(hit({ quality: 'loose', reach: 'dive' }), 'drop')).toBe(2);
    expect(hitstopFrames(hit({ overhead: true }), 'drop')).toBe(5);
  });

  it('swingProgress：重擊在接觸幀之前走得比輕推慢，接觸後同步收拍', () => {
    const mid = SWING_SWEET / 2;
    expect(swingProgress('kill', mid, 8, 4)).toBeLessThan(swingProgress('drop', mid, 8, 4));
    expect(swingProgress('kill', SWING_SWEET, 8, 4)).toBeCloseTo(0.5, 5);
    expect(swingProgress('drop', SWING_TICKS + 5, 8, 4)).toBeLessThan(1);
  });
});

describe('motionOf', () => {
  it('沒有動作時是中性姿勢', () => {
    expect(motionOf(input())).toEqual(NEUTRAL);
  });

  it('時機完美與失準的收拍姿勢不同', () => {
    const good = motionOf(input({ last: last('drive', { quality: 'perfect' }) }));
    const bad = motionOf(input({ last: last('drive', { quality: 'loose', offset: 0.9 }) }));
    expect(good.tilt).not.toBeCloseTo(bad.tilt, 2);
    expect(good.dy).not.toBeCloseTo(bad.dy, 3);
  });

  it('殺球乾淨時有殘影，失準沒有', () => {
    expect(motionOf(input({ last: last('kill') })).ghost).toBeGreaterThan(0);
    expect(motionOf(input({ last: last('kill', { quality: 'loose' }) })).ghost).toBe(0);
    expect(motionOf(input({ last: last('drop') })).ghost).toBe(0);
  });

  it('高球收拍往上撈', () => {
    expect(motionOf(input({ last: last('lob') })).dy).toBeGreaterThan(0.05);
  });

  it('引拍：殺球的後拉比短球大', () => {
    const swing = (key: Player['key']) => motionOf(input({ player: player({ swingT: 6, key }) }));
    expect(Math.abs(swing('kill').tilt)).toBeGreaterThan(Math.abs(swing('drop').tilt));
  });

  it('左右鏡像：hand 取反時傾斜與位移取反', () => {
    const r = motionOf(input({ player: player({ swingT: 6, key: 'kill' }), hand: 1 }));
    const l = motionOf(input({ player: player({ swingT: 6, key: 'kill' }), hand: -1 }));
    expect(l.tilt).toBeCloseTo(-r.tilt, 6);
    expect(l.dx).toBeCloseTo(-r.dx, 6);
  });

  it('跨步壓低拉長、撲救貼地', () => {
    const lunge = motionOf(input({ player: player({ anim: 'lunge', recover: LUNGE_RECOVER_TICKS - 4 }) }));
    expect(lunge.sy).toBeLessThan(0.9);
    expect(lunge.sx).toBeGreaterThan(1.05);
    const dive = motionOf(input({ player: player({ anim: 'dive', recover: Math.round(DIVE_RECOVER_TICKS * 0.6) }) }));
    expect(Math.abs(dive.tilt)).toBeGreaterThan(0.8);
    expect(dive.sy).toBeLessThan(0.8);
  });

  it('體力低：動畫變慢、站著時喘氣起伏', () => {
    const tired = (time: number) => motionOf(input({ player: player({ stamina: 5 }), time }));
    expect(tired(0).rate).toBeLessThan(0.85);
    expect(tired(0.3).sy).not.toBeCloseTo(tired(0.9).sy, 3);
    expect(motionOf(input({ player: player({ stamina: 100 }) })).rate).toBe(1);
  });

  it('球快到時擺出準備姿勢', () => {
    expect(motionOf(input({ incoming: 0.8 })).ready).toBeCloseTo(0.8);
  });

  it('同樣輸入得到同樣姿勢（兩台客戶端一致）', () => {
    const a = input({ player: player({ swingT: 4, key: 'boast' }), last: last('lob', { age: 7 }), incoming: 0.3, time: 1.2 });
    expect(motionOf(a)).toEqual(motionOf(structuredClone(a)));
  });
});

describe('handOf', () => {
  it('背對鏡頭正手在右、面向鏡頭左右對調', () => {
    expect(handOf(0, true)).toBe(-handOf(Math.PI, true));
    expect(handOf(0, true)).toBe(-handOf(0, false));
  });
});

describe('nick', () => {
  it('側牆撞點低於門檻才算 nick', () => {
    expect(isNick(NICK_HEIGHT)).toBe(true);
    expect(isNick(0.5)).toBe(false);
  });
});

describe('effects', () => {
  const names = Object.keys(EFFECTS) as EffectName[];

  it('五種牆面事件各用不同的 PixelFX 特效', () => {
    const mods = (['front', 'side', 'nick', 'tin', 'out'] as const).map((n) => EFFECTS[n].load.toString());
    expect(new Set(mods).size).toBe(5);
  });

  it.each(names)('%s 的 PixelFX 模組載得到且有 meta', async (name) => {
    const mod = await EFFECTS[name].load();
    expect(mod.meta.size).toHaveLength(2);
    expect(mod.meta.duration).toBeGreaterThan(0);
  });

  it('精簡模式：重特效換成 fallback，輕特效照播', () => {
    expect(resolveEffect('kill', true)).toBe('racketPerfect');
    expect(resolveEffect('landing', true)).toBeNull();
    expect(resolveEffect('front', true)).toBe('front');
    for (const n of names) expect(resolveEffect(n, false)).toBe(n);
  });
});

describe('characters', () => {
  it('名冊是四位像素角色，各有打法', () => {
    const byId = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));
    expect(CHARACTERS.map((c) => c.id)).toEqual([...CHARACTER_IDS]);
    expect(byId.baobo.style).toBe('speed');
    expect(byId.dada.style).toBe('allround');
    expect(byId.jimmy.style).toBe('control');
    expect(byId.xiaobai.style).toBe('power');
    expect(STYLE_SCALES.power.power).toBeGreaterThan(STYLE_SCALES.allround.power);
  });

  it('kai／mira 不在名冊，打法退回全能', () => {
    expect(isCharacterId('kai')).toBe(false);
    expect(isCharacterId('mira')).toBe(false);
    expect(styleOf('kai')).toBe('allround');
  });

  it('AI 對手從另外三位挑，不會撞同一位', () => {
    for (const mine of CHARACTER_IDS) {
      const seen = new Set<string>();
      for (let i = 0; i < 4; i++) seen.add(randomOpponent(mine, () => i / 4));
      expect(seen.has(mine)).toBe(false);
      expect(seen.size).toBe(3);
    }
  });
});
