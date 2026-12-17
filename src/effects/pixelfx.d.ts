/** PixelFX（MIT，https://github.com/ 上的 pixelfx 套件）沒有附型別；這裡只宣告本專案用到的部分 */
declare module 'pixelfx' {
  export interface FxFrame {
    w: number;
    h: number;
    ox: number;
    oy: number;
    color: Uint32Array;
    light: Uint32Array;
  }
  export interface FxMeta {
    name: string;
    size?: [number, number];
    origin?: [number, number];
    duration?: number;
    loop?: boolean;
    options?: Record<string, unknown>;
  }
  export interface FxModule {
    meta: FxMeta;
  }
  export interface FxInstance {
    meta: FxMeta;
    readonly t: number;
    update(dt: number): void;
    draw(frame: FxFrame, layer?: 'back' | 'front'): void;
    stop(): void;
    done(): boolean;
  }
  export interface ActHit {
    t: number;
    freeze: number;
    shake?: number;
    amp?: number;
  }
  export interface ActTiming {
    windup: number;
    recovery: number;
    hits: ActHit[];
  }
  export function createFrame(w: number, h: number, ox?: number, oy?: number): FxFrame;
  export function clearFrame(frame: FxFrame): FxFrame;
  export function createFx(mod: FxModule, options?: Record<string, unknown>): FxInstance;
  export function composite(frame: FxFrame, out: Uint8ClampedArray, bg?: number | Uint32Array | null, lightK?: number): Uint8ClampedArray;
  export function actTiming(mod: FxModule): ActTiming | null;
}

declare module 'pixelfx/fx/*' {
  import type { FxMeta } from 'pixelfx';
  export const meta: FxMeta;
}
