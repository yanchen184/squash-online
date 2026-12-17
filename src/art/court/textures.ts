import * as THREE from 'three';
import { type LoadedImage, loadImage } from '../assets';

export function bitmapToCanvas(bitmap: ImageBitmap): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('瀏覽器不支援 2D canvas');
  ctx.drawImage(bitmap, 0, 0);
  return canvas;
}

export function canvasTexture(canvas: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export async function loadTexture(relative: string, repeat?: [number, number]): Promise<{ texture: THREE.Texture; image: LoadedImage }> {
  const image = await loadImage(relative);
  const texture = canvasTexture(bitmapToCanvas(image.bitmap));
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeat[0], repeat[1]);
  }
  return { texture, image };
}

/** 設定貼圖只顯示格狀 sprite sheet 中的一格（col, row 由左上起算） */
export function showCell(texture: THREE.Texture, col: number, row: number, cols: number, rows: number): void {
  texture.repeat.set(1 / cols, 1 / rows);
  texture.offset.set(col / cols, 1 - (row + 1) / rows);
}
