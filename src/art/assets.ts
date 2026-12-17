import type { PlayerSheetTable } from './animation';
import courtTable from '../../assets/art/court/court.json';

const urls = import.meta.glob('../../assets/art/**/*.webp', { query: '?url', import: 'default', eager: true }) as Record<
  string,
  string
>;

const tableModules = import.meta.glob('../../assets/art/players/*.json', { import: 'default', eager: true }) as Record<
  string,
  unknown
>;

/** sprite 幀表 id（assets/art/players/<id>.json 的檔名） */
export type PlayerId = string;

/** 自動登記 assets/art/players/ 底下所有幀表；新角色交檔後不用改這裡 */
export const PLAYER_TABLES: Readonly<Record<PlayerId, PlayerSheetTable>> = Object.fromEntries(
  Object.entries(tableModules).map(([path, table]) => [path.replace(/^.*\/(.+)\.json$/, '$1'), table as PlayerSheetTable]),
);

export const PLAYER_IDS: readonly PlayerId[] = Object.keys(PLAYER_TABLES).sort();

/** 舊的寫實風幀表；像素角色缺圖時退回它 */
export const FALLBACK_SPRITE: PlayerId = 'kai';
const LEGACY_SPRITES: readonly PlayerId[] = ['kai', 'mira'];

export function hasSprite(id: string): boolean {
  return id in PLAYER_TABLES;
}

/** 像素角色用最近鄰取樣；舊幀表維持線性 */
export function isPixelArt(id: PlayerId): boolean {
  return !LEGACY_SPRITES.includes(id);
}

const warned = new Set<string>();

/** 角色 id → 實際使用的幀表 id；缺圖退回 kai，開發模式警告一次 */
export function spriteFor(characterId: string): PlayerId {
  if (hasSprite(characterId)) return characterId;
  if (import.meta.env.DEV && !warned.has(characterId)) {
    warned.add(characterId);
    console.warn(`[art] 角色 ${characterId} 還沒有幀表，先用 ${FALLBACK_SPRITE} 代替`);
  }
  return FALLBACK_SPRITE;
}

export interface GridSheet {
  file: string;
  cellWidth: number;
  cellHeight: number;
  cols: number;
  rows: number;
  width: number;
  height: number;
  bytes: number;
}

export interface CourtAssetTable {
  textures: Record<string, { file: string; width: number; height: number; bytes: number }>;
  crowd: GridSheet[];
  fx: GridSheet & { names: string[] };
}

export const COURT_ASSETS = courtTable as unknown as CourtAssetTable;

/** 相對於 assets/art/ 的路徑 → 打包後網址 */
export function assetUrl(relative: string): string {
  const url = urls[`../../assets/art/${relative}`];
  if (!url) throw new Error(`找不到素材：${relative}`);
  return url;
}

export interface LoadedImage {
  file: string;
  url: string;
  bitmap: ImageBitmap;
  width: number;
  height: number;
  bytes: number;
  /** 下載＋解碼毫秒數 */
  loadMs: number;
}

const cache = new Map<string, Promise<LoadedImage>>();

export function loadImage(relative: string): Promise<LoadedImage> {
  const existing = cache.get(relative);
  if (existing) return existing;
  const task = (async (): Promise<LoadedImage> => {
    const url = assetUrl(relative);
    const start = performance.now();
    const response = await fetch(url);
    if (!response.ok) throw new Error(`素材載入失敗 ${relative}：HTTP ${response.status}`);
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    return {
      file: relative,
      url,
      bitmap,
      width: bitmap.width,
      height: bitmap.height,
      bytes: blob.size,
      loadMs: performance.now() - start,
    };
  })();
  cache.set(relative, task);
  task.catch(() => cache.delete(relative));
  return task;
}

export function loadedImages(): Promise<LoadedImage[]> {
  return Promise.all([...cache.values()]);
}
