import type { PlayerSheetTable } from './animation';
import kaiTable from '../../assets/art/players/kai.json';
import miraTable from '../../assets/art/players/mira.json';
import courtTable from '../../assets/art/court/court.json';

const urls = import.meta.glob('../../assets/art/**/*.webp', { query: '?url', import: 'default', eager: true }) as Record<
  string,
  string
>;

export const PLAYER_IDS = ['kai', 'mira'] as const;
export type PlayerId = (typeof PLAYER_IDS)[number];

export const PLAYER_TABLES: Record<PlayerId, PlayerSheetTable> = {
  kai: kaiTable as unknown as PlayerSheetTable,
  mira: miraTable as unknown as PlayerSheetTable,
};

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
