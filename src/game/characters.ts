import { tr } from '../i18n';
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

/** 名冊順序就是選角畫面的排列順序 */
export const CHARACTER_IDS = ['baobo', 'dada', 'jimmy', 'xiaobai'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export interface CharacterParams {
  id: CharacterId;
  name: string;
  style: MotionStyle;
  /** 打法標籤，例如「速度型」 */
  styleLabel: string;
  /** 代表色（docs/characters/README.md 色票） */
  color: string;
  /** 一句話說明打法 */
  blurb: string;
}

export const CHARACTERS: readonly CharacterParams[] = [
  { id: 'baobo', name: tr('包柏'), style: 'speed', styleLabel: tr('速度型'), color: '#B6F23A', blurb: tr('步伐快、跨步撲救幅度大') },
  { id: 'dada', name: tr('達達'), style: 'allround', styleLabel: tr('全能型'), color: '#F5C21B', blurb: tr('各種球路手感平均') },
  { id: 'jimmy', name: tr('吉米'), style: 'control', styleLabel: tr('控球型'), color: '#3FC4E8', blurb: tr('放短、反彈球準，失準晃動小') },
  { id: 'xiaobai', name: tr('小白'), style: 'power', styleLabel: tr('力量型'), color: '#FF5A1F', blurb: tr('殺球引拍大、重擊停格長') },
];

export const DEFAULT_CHARACTER: CharacterId = 'dada';

export function isCharacterId(value: unknown): value is CharacterId {
  return typeof value === 'string' && (CHARACTER_IDS as readonly string[]).includes(value);
}

export function characterOf(id: CharacterId): CharacterParams {
  const found = CHARACTERS.find((c) => c.id === id);
  if (!found) throw new Error(`未知角色：${id}`);
  return found;
}

export function styleOf(id: string): MotionStyle {
  return isCharacterId(id) ? characterOf(id).style : 'allround';
}

/** AI 對手：從其他三位隨機挑一位。random 回傳 [0,1) */
export function randomOpponent(mine: CharacterId, random: () => number = Math.random): CharacterId {
  const others = CHARACTER_IDS.filter((id) => id !== mine);
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))];
}

/** 場上兩邊的打法，依 side 排列，給 createMatch 的 styles */
export function lineupStyles(lineup: readonly [CharacterId, CharacterId]): readonly [PlayStyle, PlayStyle] {
  return [characterOf(lineup[0]).style, characterOf(lineup[1]).style];
}
