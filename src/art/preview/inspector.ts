import type { FrameSelection, PlayerSheetTable } from '../animation';
import type { LoadedImage } from '../assets';

const CHECKER = 12;

function checker(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.fillStyle = '#2b3047';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#353b55';
  for (let y = 0; y < h; y += CHECKER) {
    for (let x = (y / CHECKER) % 2 ? CHECKER : 0; x < w; x += CHECKER * 2) ctx.fillRect(x, y, CHECKER, CHECKER);
  }
}

/** 畫出目前幀的放大圖（含錨點十字）與同狀態同朝向的 8 幀膠卷 */
export function drawInspector(
  frameCanvas: HTMLCanvasElement,
  stripCanvas: HTMLCanvasElement,
  source: CanvasImageSource,
  table: PlayerSheetTable,
  selection: FrameSelection,
): void {
  const { rect } = selection;
  const ctx = frameCanvas.getContext('2d');
  const strip = stripCanvas.getContext('2d');
  if (!ctx || !strip) return;

  checker(ctx, frameCanvas.width, frameCanvas.height);
  const scale = Math.min(frameCanvas.width / rect.w, frameCanvas.height / rect.h);
  const dw = rect.w * scale;
  const dh = rect.h * scale;
  const ox = (frameCanvas.width - dw) / 2;
  const oy = (frameCanvas.height - dh) / 2;
  ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, ox, oy, dw, dh);
  ctx.strokeStyle = 'rgba(255,138,30,0.9)';
  ctx.lineWidth = 1;
  const ax = ox + table.anchor.x * scale;
  const ay = oy + table.anchor.y * scale;
  ctx.beginPath();
  ctx.moveTo(ax - 10, ay);
  ctx.lineTo(ax + 10, ay);
  ctx.moveTo(ax, ay - 10);
  ctx.lineTo(ax, ay + 10);
  ctx.stroke();

  checker(strip, stripCanvas.width, stripCanvas.height);
  const sheet = table.states[selection.state];
  const cellW = stripCanvas.width / sheet.frames;
  const s = Math.min(cellW / rect.w, stripCanvas.height / rect.h);
  for (let i = 0; i < sheet.frames; i += 1) {
    const r = sheet.rects.find((x) => x.facing === selection.facing && x.index === i);
    if (!r) continue;
    const x = i * cellW + (cellW - r.w * s) / 2;
    strip.drawImage(source, r.x, r.y, r.w, r.h, x, 0, r.w * s, r.h * s);
    if (i === selection.index) {
      strip.strokeStyle = '#ff8a1e';
      strip.lineWidth = 2;
      strip.strokeRect(i * cellW + 1, 1, cellW - 2, stripCanvas.height - 2);
    }
    strip.fillStyle = 'rgba(255,255,255,0.7)';
    strip.font = '11px system-ui, sans-serif';
    strip.fillText(String(i + 1), i * cellW + 4, stripCanvas.height - 5);
  }
}

export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(1)} KB`;
}

/** 已載入圖檔清單：檔名、尺寸、大小、載入毫秒 */
export function renderAssetTable(tbody: HTMLElement, totalEl: HTMLElement, images: LoadedImage[]): void {
  const sorted = [...images].sort((a, b) => a.file.localeCompare(b.file));
  tbody.replaceChildren(
    ...sorted.map((img) => {
      const tr = document.createElement('tr');
      for (const text of [img.file, `${img.width}×${img.height}`, formatBytes(img.bytes), `${img.loadMs.toFixed(0)} ms`]) {
        const td = document.createElement('td');
        td.textContent = text;
        tr.append(td);
      }
      return tr;
    }),
  );
  const bytes = sorted.reduce((sum, img) => sum + img.bytes, 0);
  totalEl.textContent = `${sorted.length} 個檔案，共 ${formatBytes(bytes)}`;
}
