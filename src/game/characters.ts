import type { PlayStyle } from '../sim/types';

/** 角色打法：表現層用它決定動作幅度，sim 用它決定體力與步速（src/sim/stamina.ts 的 STAMINA_STYLES） */
export type MotionStyle = PlayStyle;

export interface StyleScales {
  /** 引拍、收拍幅度與重擊感倍率 */
  power: number;
  /** 步法、跨步、撲救的幅度倍率 */
  speed: number;
  /** 0～1：失準時身體晃動的抑制量 */
  control: number;
}

export const STYLE_SCALES: Record<MotionStyle, StyleScales> = {
  allround: { power: 1, speed: 1, control: 0.5 },
  power: { power: 1.25, speed: 0.9, control: 0.3 },
  speed: { power: 0.9, speed: 1.3, control: 0.5 },
  control: { power: 0.85, speed: 1, control: 1 },
};

/**
 * 角色參數。sprite 為 null 的角色美術尚未完成，不能上場；有幀表後把 sprite 填上 assets 的 PlayerId。
 */
export interface CharacterParams {
  id: string;
  name: string;
  style: MotionStyle;
  /** 對應的 sprite 幀表（assets.PLAYER_TABLES 的 key）；null = 尚無美術 */
  sprite: 'kai' | 'mira' | null;
  /** 一句話說明打法 */
  blurb: string;
}

export const CHARACTERS: readonly CharacterParams[] = [
  { id: 'kai', name: 'Kai', style: 'allround', sprite: 'kai', blurb: '現役角色' },
  { id: 'mira', name: 'Mira', style: 'speed', sprite: 'mira', blurb: '現役角色' },
  { id: 'dada', name: '達達', style: 'allround', sprite: null, blurb: '全能型：各球路手感平均' },
  { id: 'xiaobai', name: '小白', style: 'power', sprite: null, blurb: '力量型：殺球、重扣引拍大、停格長' },
  { id: 'bob', name: '包柏', style: 'speed', sprite: null, blurb: '速度型：步伐、跨步撲救、魚躍幅度大' },
  { id: 'jimmy', name: '吉米', style: 'control', sprite: null, blurb: '控球型：放短、反彈球準，失準晃動小' },
];

/** sprite 幀表 id 對應的風格；沒有登記的用 allround */
export function styleOfSprite(sprite: string): MotionStyle {
  return CHARACTERS.find((c) => c.sprite === sprite)?.style ?? 'allround';
}

/** 本機對戰的對手：選 Kai 就對 Mira，反之亦然 */
export function opponentSprite(sprite: 'kai' | 'mira'): 'kai' | 'mira' {
  return sprite === 'kai' ? 'mira' : 'kai';
}

/** 本機對戰雙方的打法：[玩家, 對手] */
export function localStyles(sprite: 'kai' | 'mira'): readonly [PlayStyle, PlayStyle] {
  return [styleOfSprite(sprite), styleOfSprite(opponentSprite(sprite))];
}
