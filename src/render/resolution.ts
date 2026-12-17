/** 動態解析度：每秒量一次幀率，低於 LOW_FPS 就降 pixel ratio，連續 RAISE_AFTER 秒高於 HIGH_FPS 才升回 */
export const LOW_FPS = 50;
export const HIGH_FPS = 58;
export const RAISE_AFTER = 3;
const WINDOW_MS = 1000;
const STEP = 0.25;
const MIN_RATIO = 0.5;
/** 單幀超過這個毫秒數（切分頁、載入貼圖）不列入統計 */
const HICCUP_MS = 200;

export class AdaptiveResolution {
  private ratio: number;
  private frames = 0;
  private elapsed = 0;
  private goodWindows = 0;

  constructor(private readonly max: number) {
    this.ratio = max;
  }

  get current(): number {
    return this.ratio;
  }

  /** 記一幀；pixel ratio 需要改時回傳新值，否則回傳 null */
  sample(frameMs: number): number | null {
    if (frameMs <= 0 || frameMs > HICCUP_MS) return null;
    this.frames += 1;
    this.elapsed += frameMs;
    if (this.elapsed < WINDOW_MS) return null;
    const fps = (this.frames * 1000) / this.elapsed;
    this.frames = 0;
    this.elapsed = 0;
    if (fps < LOW_FPS) {
      this.goodWindows = 0;
      return this.set(Math.max(MIN_RATIO, this.ratio - STEP));
    }
    if (fps < HIGH_FPS) {
      this.goodWindows = 0;
      return null;
    }
    this.goodWindows += 1;
    if (this.goodWindows < RAISE_AFTER) return null;
    this.goodWindows = 0;
    return this.set(Math.min(this.max, this.ratio + STEP));
  }

  private set(next: number): number | null {
    if (next === this.ratio) return null;
    this.ratio = next;
    return next;
  }
}
