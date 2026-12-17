import * as THREE from 'three';
import { type AnimInput, type FrameSelection, type PlayerState, playbackRate, selectFrame } from './animation';
import { resolveFrame, statesWithFrames } from './fallback';
import { type LoadedImage, PLAYER_TABLES, type PlayerId, isPixelArt, loadImage } from './assets';
import { PIXEL_SPRITE_PIXELS_PER_METER, SPRITE_PIXELS_PER_METER } from './court/dimensions';
import { kitSpecOf, recolorPixels } from './kits';
import { bitmapToCanvas, canvasTexture } from './court/textures';

export interface SheetTexture {
  texture: THREE.CanvasTexture;
  image: LoadedImage;
}

const sheetCache = new Map<string, Promise<SheetTexture>>();

/** 載入某球員某狀態的 sprite sheet，依球衣色換色後做成貼圖；結果快取 */
export function loadSheet(player: PlayerId, state: PlayerState, kitId: string): Promise<SheetTexture> {
  const key = `${player}/${state}/${kitId}`;
  const cached = sheetCache.get(key);
  if (cached) return cached;
  const promise = (async () => {
    const spec = kitSpecOf(player);
    const kit = spec.kits.find((k) => k.id === kitId);
    if (!kit) throw new Error(`球員 ${player} 沒有球衣 ${kitId}`);
    const image = await loadImage(PLAYER_TABLES[player].states[state].file);
    const canvas = bitmapToCanvas(image.bitmap);
    if (kit.hue !== spec.sourceHue) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('瀏覽器不支援 2D canvas');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const recolored = recolorPixels(data.data, spec, kit.hue);
      ctx.putImageData(new ImageData(new Uint8ClampedArray(recolored), canvas.width, canvas.height), 0, 0);
    }
    const texture = canvasTexture(canvas);
    const filter = isPixelArt(player) ? THREE.NearestFilter : THREE.LinearFilter;
    texture.magFilter = filter;
    texture.minFilter = filter;
    texture.generateMipmaps = false;
    if (isPixelArt(player)) texture.anisotropy = 1;
    return { texture, image };
  })();
  sheetCache.set(key, promise);
  promise.catch(() => sheetCache.delete(key));
  return promise;
}

/** 一幀實際畫出的內容：要求的狀態可能因缺幀而退回替代狀態 */
export interface ShownFrame extends FrameSelection {
  requested: PlayerState;
  mirrored: boolean;
}

/**
 * 球員看板：THREE.Sprite 永遠面向鏡頭，依幀表切換貼圖區塊。
 * 缺幀時退回同一位球員已有的最接近狀態（見 fallback.ts），左右缺一邊時水平鏡像。
 */
export class PlayerSprite {
  readonly sprite: THREE.Sprite;
  private readonly material: THREE.SpriteMaterial;
  private textures = new Map<PlayerState, THREE.Texture>();
  private loading = new Set<PlayerState>();
  private generation = 0;
  private player: PlayerId;
  private kitId: string;
  private readonly base = new THREE.Vector2(1, 1);
  last: ShownFrame | null = null;
  /** 背景載入失敗時呼叫（預設寫 console.error） */
  onError: (error: unknown) => void = (error) => console.error(error);

  constructor(player: PlayerId, kitId: string) {
    this.player = player;
    this.kitId = kitId;
    this.material = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.1 });
    this.sprite = new THREE.Sprite(this.material);
    this.applyTableGeometry();
  }

  private applyTableGeometry(): void {
    const table = PLAYER_TABLES[this.player];
    this.sprite.center.set(table.anchor.x / table.cellWidth, 1 - table.anchor.y / table.cellHeight);
    const ppm = table.pixelsPerMeter ?? (isPixelArt(this.player) ? PIXEL_SPRITE_PIXELS_PER_METER : SPRITE_PIXELS_PER_METER);
    this.base.set(table.cellWidth / ppm, table.cellHeight / ppm);
    this.sprite.scale.set(this.base.x, this.base.y, 1);
  }

  /** 表現層變形：以腳底錨點為軸傾斜、縮放、位移；鏡像幀的傾斜方向不變（世界座標） */
  setTransform(t: { dx: number; dy: number; tilt: number; sx: number; sy: number }): void {
    this.sprite.position.set(t.dx, t.dy, 0);
    this.sprite.scale.set(this.base.x * t.sx, this.base.y * t.sy, 1);
    this.material.rotation = t.tilt;
  }

  /** 目前這一幀用的貼圖（殘影共用） */
  get map(): THREE.Texture | null {
    return this.material.map;
  }

  /** 換球員或球衣，等指定狀態載入完成；幀表中沒有任何幀的狀態略過不載 */
  async setLook(player: PlayerId, kitId: string, states: readonly PlayerState[]): Promise<SheetTexture[]> {
    this.generation += 1;
    this.player = player;
    this.kitId = kitId;
    this.textures.forEach((t) => t.dispose());
    this.textures = new Map();
    this.loading = new Set();
    this.last = null;
    this.applyTableGeometry();
    const drawable = new Set(statesWithFrames(PLAYER_TABLES[player]));
    const wanted = states.filter((s) => drawable.has(s));
    const generation = this.generation;
    const sheets = await Promise.all(wanted.map((s) => loadSheet(player, s, kitId)));
    if (generation === this.generation) {
      wanted.forEach((state, i) => {
        // 每個看板各自 clone，才能各自設定 offset
        if (!this.textures.has(state)) this.textures.set(state, sheets[i].texture.clone());
      });
    }
    return sheets;
  }

  /** 背景載入其餘有幀的狀態，載入前先以替代狀態顯示 */
  preloadRest(): void {
    for (const state of statesWithFrames(PLAYER_TABLES[this.player])) this.ensure(state);
  }

  private ensure(state: PlayerState): void {
    if (this.textures.has(state) || this.loading.has(state)) return;
    this.loading.add(state);
    const generation = this.generation;
    loadSheet(this.player, state, this.kitId)
      .then((sheet) => {
        if (generation !== this.generation) return;
        this.textures.set(state, sheet.texture.clone());
      })
      .catch((error: unknown) => {
        if (generation === this.generation) this.onError(error);
      })
      .finally(() => {
        if (generation === this.generation) this.loading.delete(state);
      });
  }

  get look(): { player: PlayerId; kitId: string } {
    return { player: this.player, kitId: this.kitId };
  }

  /**
   * 依動畫輸入顯示一幀；沒有任何可用貼圖時回傳 null 並保持上一幀。
   * 給了 progress（已播放的整段長度倍數，0.5 = 播到一半）時忽略 input.t，
   * 依實際畫出的那張圖換算時間，退回別的狀態時動作節奏仍對得上。
   */
  show(input: AnimInput, progress?: number): ShownFrame | null {
    const table = PLAYER_TABLES[this.player];
    const target = resolveFrame(table, input.state, input.facing);
    if (target) this.ensure(target.state);
    const resolved = resolveFrame(table, input.state, input.facing, (s) => this.textures.has(s));
    if (!resolved) return null;
    const sheet = table.states[resolved.state];
    const t = progress === undefined ? input.t : (progress * sheet.frames) / (sheet.fps * playbackRate(resolved.state, input.speed));
    const selection = selectFrame(table, { ...input, t, state: resolved.state, facing: resolved.facing });
    const texture = this.textures.get(resolved.state);
    if (!texture) return null;
    const { rect, sheetWidth, sheetHeight } = selection;
    const u0 = rect.x / sheetWidth;
    const du = rect.w / sheetWidth;
    texture.repeat.set(resolved.mirrored ? -du : du, rect.h / sheetHeight);
    texture.offset.set(resolved.mirrored ? u0 + du : u0, 1 - (rect.y + rect.h) / sheetHeight);
    const anchorX = table.anchor.x / table.cellWidth;
    this.sprite.center.x = resolved.mirrored ? 1 - anchorX : anchorX;
    if (this.material.map !== texture) {
      this.material.map = texture;
      this.material.needsUpdate = true;
    }
    this.last = { ...selection, requested: input.state, mirrored: resolved.mirrored };
    return this.last;
  }

  dispose(): void {
    this.generation += 1;
    this.textures.forEach((t) => t.dispose());
    this.material.dispose();
  }
}
