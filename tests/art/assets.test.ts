import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLAYER_STATES, type PlayerSheetTable } from '../../src/art/animation';
import kai from '../../assets/art/players/kai.json';
import mira from '../../assets/art/players/mira.json';
import courtJson from '../../assets/art/court/court.json';
import type { CourtAssetTable } from '../../src/art/assets';

const court = courtJson as unknown as CourtAssetTable;
const ART = join(import.meta.dirname, '../../assets/art');

/** 讀 WebP 檔頭的畫布寬高（VP8X 擴充格式或 VP8 有損格式） */
function webpSize(path: string): { width: number; height: number } {
  const buf = readFileSync(path);
  expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
  expect(buf.toString('ascii', 8, 12)).toBe('WEBP');
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return {
      width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
      height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)),
    };
  }
  expect(chunk).toBe('VP8 ');
  return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
}

function expectMatches(file: string, width: number, height: number, bytes: number): void {
  const path = join(ART, file);
  expect(statSync(path).size, file).toBe(bytes);
  expect(webpSize(path), file).toEqual({ width, height });
}

describe('素材檔與幀表一致', () => {
  const tables = [kai, mira] as unknown as PlayerSheetTable[];

  it.each(tables.map((t) => [t.player, t] as const))('%s 每張 sheet 的尺寸與大小相符', (_name, table) => {
    for (const state of PLAYER_STATES) {
      const sheet = table.states[state];
      expectMatches(sheet.file, sheet.width, sheet.height, sheet.bytes);
    }
  });

  it('揮拍至少 6 幀、跑步至少 8 幀', () => {
    for (const table of tables) {
      expect(table.states.swing_fore.frames).toBeGreaterThanOrEqual(6);
      expect(table.states.swing_back.frames).toBeGreaterThanOrEqual(6);
      expect(table.states.run.frames).toBeGreaterThanOrEqual(8);
    }
  });

  it('球場貼圖、觀眾、特效圖集的尺寸與大小相符', () => {
    for (const tex of Object.values(court.textures)) expectMatches(tex.file, tex.width, tex.height, tex.bytes);
    for (const sheet of court.crowd) expectMatches(sheet.file, sheet.width, sheet.height, sheet.bytes);
    expectMatches(court.fx.file, court.fx.width, court.fx.height, court.fx.bytes);
  });
});
