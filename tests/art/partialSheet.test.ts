import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { PlayerSheetTable, PlayerState } from '../../src/art/animation';
import type { LoadedImage } from '../../src/art/assets';

/** 從 kai 的幀表複製指定狀態，其餘狀態鍵整個拿掉（跟還沒畫完的角色交出來的 json 一樣） */
function partial(base: PlayerSheetTable, id: string, keep: readonly PlayerState[]): PlayerSheetTable {
  const states = Object.fromEntries(keep.map((s) => [s, base.states[s]])) as PlayerSheetTable['states'];
  return { ...base, player: id, states };
}

const PARTIAL: Record<string, readonly PlayerState[]> = {
  only_idle: ['idle'],
  idle_run: ['idle', 'run'],
  idle_swings: ['idle', 'run', 'swing_fore', 'swing_back'],
};

vi.mock('../../src/art/assets', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/art/assets')>();
  const tables = { ...real.PLAYER_TABLES };
  for (const [id, keep] of Object.entries(PARTIAL)) tables[id] = partial(real.PLAYER_TABLES.kai, id, keep);
  return {
    ...real,
    PLAYER_TABLES: tables,
    spriteFor: (id: string) => (id in tables ? id : real.FALLBACK_SPRITE),
    loadImage: async (file: string): Promise<LoadedImage> => ({
      file,
      url: file,
      bitmap: { width: 1, height: 1 } as ImageBitmap,
      width: 1,
      height: 1,
      bytes: 0,
      loadMs: 0,
    }),
  };
});

vi.mock('../../src/art/court/textures', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/art/court/textures')>()),
  bitmapToCanvas: () => ({}) as HTMLCanvasElement,
  canvasTexture: () => new THREE.CanvasTexture({} as HTMLCanvasElement),
}));

vi.mock('../../src/render/player', () => ({
  PlayerModel: class {
    readonly root = new THREE.Group();
    pose(): void {}
    setShirt(): void {}
  },
}));

const { SpritePlayer } = await import('../../src/render/spritePlayer');
const { NEUTRAL } = await import('../../src/render/motion');
const { animationOf } = await import('../../src/sim/anim');
const { aiInput, createAi, viewFor } = await import('../../src/sim/ai');
const { createMatch, step } = await import('../../src/sim/match');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('幀表缺狀態的角色打完一局', () => {
  it.each(Object.entries(PARTIAL))('%s：每個 tick 都畫得出人、不丟例外', async (id, keep) => {
    const errors: unknown[] = [];
    const players = [0, 1].map(() => new SpritePlayer(id, 0xffffff, (e) => errors.push(e)));
    await flush();
    await flush();

    let s = createMatch({ mode: 'match', bestOf: 1, seed: 7 });
    const ais = [createAi(3, 'normal'), createAi(9, 'normal')];
    const requested = new Set<PlayerState>();
    const shown = new Set<PlayerState>();
    let ticks = 0;
    while (s.score.games[0] + s.score.games[1] < 1) {
      s = step(s, [aiInput(viewFor(s, 0), 0, ais[0]), aiInput(viewFor(s, 1), 1, ais[1])]);
      ticks += 1;
      expect(ticks).toBeLessThan(60 * 60 * 15);
      for (const side of [0, 1] as const) {
        const p = s.players[side];
        const anim = animationOf(s, side);
        const ready = ticks % 3 === 0 ? 1 : 0;
        players[side]!.pose(p.x, p.z, anim, p.swingT, { transform: { ...NEUTRAL, ready }, stroke: 'drive', hand: 1 });
        requested.add(anim.state as PlayerState);
        const now = players[side]!.shownState;
        expect(now).not.toBeNull();
        shown.add(now!);
        expect(players[side]!.sprite.sprite.visible).toBe(true);
      }
    }

    expect(errors).toEqual([]);
    expect([...shown].every((st) => keep.includes(st))).toBe(true);
    // 整局真的要過缺圖的動作，測試才有意義
    expect([...requested].some((st) => !keep.includes(st))).toBe(true);
  });
});
