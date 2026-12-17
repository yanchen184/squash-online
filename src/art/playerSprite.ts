import * as THREE from 'three';
import { type AnimInput, type FrameSelection, type PlayerState, selectFrame } from './animation';
import { type LoadedImage, PLAYER_TABLES, type PlayerId, loadImage } from './assets';
import { SPRITE_PIXELS_PER_METER } from './court/dimensions';
import { PLAYER_KITS, recolorPixels } from './kits';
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
    const spec = PLAYER_KITS[player];
    const kit = spec.kits.find((k) => k.id === kitId);
    if (!kit) throw new Error(`球員 ${player} 沒有球衣 ${kitId}`);
    const image = await loadImage(`players/${PLAYER_TABLES[player].states[state].file}`);
    const canvas = bitmapToCanvas(image.bitmap);
    if (kit.hue !== spec.sourceHue) {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('瀏覽器不支援 2D canvas');
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const recolored = recolorPixels(data.data, spec, kit.hue);
      ctx.putImageData(new ImageData(new Uint8ClampedArray(recolored), canvas.width, canvas.height), 0, 0);
    }
    const texture = canvasTexture(canvas);
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    return { texture, image };
  })();
  sheetCache.set(key, promise);
  promise.catch(() => sheetCache.delete(key));
  return promise;
}

/** 球員看板：THREE.Sprite 永遠面向鏡頭，依 selectFrame 的結果切換貼圖區塊 */
export class PlayerSprite {
  readonly sprite: THREE.Sprite;
  private readonly material: THREE.SpriteMaterial;
  private readonly textures = new Map<PlayerState, THREE.Texture>();
  private player: PlayerId;
  private kitId: string;
  last: FrameSelection | null = null;

  constructor(player: PlayerId, kitId: string) {
    this.player = player;
    this.kitId = kitId;
    this.material = new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.1 });
    this.sprite = new THREE.Sprite(this.material);
    const table = PLAYER_TABLES[player];
    this.sprite.center.set(table.anchor.x / table.cellWidth, 1 - table.anchor.y / table.cellHeight);
    this.sprite.scale.set(table.cellWidth / SPRITE_PIXELS_PER_METER, table.cellHeight / SPRITE_PIXELS_PER_METER, 1);
  }

  /** 換球員或球衣後，預先載入指定狀態的貼圖 */
  async setLook(player: PlayerId, kitId: string, states: readonly PlayerState[]): Promise<SheetTexture[]> {
    this.player = player;
    this.kitId = kitId;
    this.textures.forEach((t) => t.dispose());
    this.textures.clear();
    const sheets = await Promise.all(states.map((s) => loadSheet(player, s, kitId)));
    states.forEach((state, i) => {
      // 每個看板各自 clone，才能各自設定 offset
      this.textures.set(state, sheets[i].texture.clone());
    });
    return sheets;
  }

  get look(): { player: PlayerId; kitId: string } {
    return { player: this.player, kitId: this.kitId };
  }

  /** 依動畫輸入顯示一幀；該狀態貼圖尚未載入時回傳 null 並保持上一幀 */
  show(input: AnimInput): FrameSelection | null {
    const table = PLAYER_TABLES[this.player];
    const selection = selectFrame(table, input);
    const texture = this.textures.get(selection.state);
    if (!texture) return null;
    const { rect, sheetWidth, sheetHeight } = selection;
    texture.repeat.set(rect.w / sheetWidth, rect.h / sheetHeight);
    texture.offset.set(rect.x / sheetWidth, 1 - (rect.y + rect.h) / sheetHeight);
    if (this.material.map !== texture) {
      this.material.map = texture;
      this.material.needsUpdate = true;
    }
    this.last = selection;
    return selection;
  }

  dispose(): void {
    this.textures.forEach((t) => t.dispose());
    this.material.dispose();
  }
}
