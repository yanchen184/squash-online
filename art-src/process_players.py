"""把 Codex 產的球員序列圖（2x4 格、綠幕）切成透明幀，對齊腳底，輸出 WebP sprite sheet 與 JSON 幀表。

用法：python art-src/process_players.py
輸入：art-src/raw/<player>-<state>-<facing>.png
輸出：assets/art/players/<player>/<state>.webp、assets/art/players/<player>.json、art-src/logs/qa-metrics.json
"""
from __future__ import annotations

import json
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "art-src" / "raw"
OUT = ROOT / "assets" / "art" / "players"
METRICS = ROOT / "art-src" / "logs" / "qa-metrics.json"

PLAYERS = ["kai", "mira"]
STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
FACINGS = ["back", "front", "left", "right"]
FRAMES = 8
GRID_COLS, GRID_ROWS = 4, 2

SCALE = 0.55
CELL_W, CELL_H = 352, 320
ANCHOR_X, ANCHOR_Y = CELL_W // 2, CELL_H - 10
MIN_COMPONENT = 60

FPS = {
    "idle": 8, "run": 14, "shuffle": 12, "swing_fore": 16, "swing_back": 16,
    "lunge": 12, "dive": 12, "serve": 12, "celebrate": 10, "dejected": 6,
}
LOOP = {"idle", "run", "shuffle", "celebrate", "dejected"}


@dataclass
class Frame:
    image: Image.Image
    anchor_x: float
    bottom: int
    height: int
    width: int


def chroma_key(rgb: np.ndarray) -> np.ndarray:
    """回傳 RGBA；綠幕轉透明並去除邊緣綠色溢色。"""
    r, g, b = (rgb[..., i].astype(np.int32) for i in range(3))
    spill = g - np.maximum(r, b)
    alpha = np.clip((90 - spill) / 50.0, 0.0, 1.0)
    alpha[g < 90] = 1.0
    out = rgb.astype(np.int32).copy()
    fringe = spill > 0
    out[..., 1] = np.where(fringe, np.minimum(g, np.maximum(r, b)), g)
    rgba = np.dstack([out, (alpha * 255).astype(np.int32)]).clip(0, 255).astype(np.uint8)
    return rgba


def split_frames(rgba: np.ndarray) -> list[Frame | None]:
    h, w = rgba.shape[:2]
    cell_w, cell_h = w / GRID_COLS, h / GRID_ROWS
    solid = rgba[..., 3] > 128
    labels, count = ndimage.label(solid, structure=np.ones((3, 3)))
    if count == 0:
        return [None] * FRAMES
    idx = np.arange(1, count + 1)
    sizes = ndimage.sum(solid, labels, idx)
    centers = ndimage.center_of_mass(solid, labels, idx)
    owner = np.zeros(count + 1, dtype=np.int32) - 1
    for i, (size, (cy, cx)) in enumerate(zip(sizes, centers), start=1):
        if size < MIN_COMPONENT:
            continue
        col = min(GRID_COLS - 1, int(cx // cell_w))
        row = min(GRID_ROWS - 1, int(cy // cell_h))
        owner[i] = row * GRID_COLS + col
    soft = rgba[..., 3] > 0
    # 半透明邊緣歸屬最近的實心元件
    _, nearest = ndimage.distance_transform_edt(~solid, return_indices=True)
    nearest_label = labels[nearest[0], nearest[1]]
    frames: list[Frame | None] = []
    for f in range(FRAMES):
        mask = soft & (owner[nearest_label] == f)
        if mask.sum() < 500:
            frames.append(None)
            continue
        ys, xs = np.nonzero(mask)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        crop = rgba[y0:y1, x0:x1].copy()
        crop[..., 3] = np.where(mask[y0:y1, x0:x1], crop[..., 3], 0)
        feet_band = mask[y1 - max(4, (y1 - y0) // 7):y1, x0:x1]
        fx = np.nonzero(feet_band)[1]
        anchor_x = float((fx.min() + fx.max()) / 2) if fx.size else (x1 - x0) / 2
        frames.append(Frame(Image.fromarray(crop, "RGBA"), anchor_x, int(y1 - y0), int(y1 - y0), int(x1 - x0)))
    return frames


def place(frame: Frame) -> tuple[Image.Image, bool]:
    w = max(1, round(frame.width * SCALE))
    h = max(1, round(frame.height * SCALE))
    img = frame.image.resize((w, h), Image.LANCZOS)
    left = round(ANCHOR_X - frame.anchor_x * SCALE)
    top = ANCHOR_Y - h
    cell = Image.new("RGBA", (CELL_W, CELL_H), (0, 0, 0, 0))
    cell.alpha_composite(img, (max(0, left), max(0, top)), (max(0, -left), max(0, -top)))
    clipped = left < 0 or top < 0 or left + w > CELL_W
    return cell, clipped


def color_signature(frame: Frame) -> list[float]:
    """以 12 格色相直方圖（飽和像素）描述服裝配色，用來找走樣幀。"""
    arr = np.asarray(frame.image.convert("RGBA")).astype(np.float32) / 255
    a = arr[..., 3] > 0.5
    rgb = arr[..., :3][a]
    if rgb.size == 0:
        return [0.0] * 12
    hsv = np.asarray(Image.fromarray((rgb[None] * 255).astype(np.uint8), "RGB").convert("HSV"))[0].astype(np.float32)
    sat = hsv[:, 1] > 90
    hist, _ = np.histogram(hsv[sat, 0], bins=12, range=(0, 256))
    total = max(1, hist.sum())
    return [round(float(v) / total, 4) for v in hist]


# 朝左一律由朝右的原圖水平鏡像產生（生圖模型常把朝左畫成朝右）
MIRROR_OF = {"left": "right"}
# 原圖「朝右」實際畫成朝左的表，處理時反轉鏡像方向
RIGHT_RAW_FACES_LEFT: set[str] = set()


def source_for(pid: str, state: str, facing: str) -> tuple[str, bool]:
    base = MIRROR_OF.get(facing, facing)
    mirror = facing in MIRROR_OF
    if base == "right" and f"{pid}-{state}-right" in RIGHT_RAW_FACES_LEFT:
        mirror = not mirror
    return f"{pid}-{state}-{base}", mirror


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    metrics: dict[str, dict] = {}
    missing: list[str] = []
    for pid in PLAYERS:
        table = {
            "player": pid,
            "cellWidth": CELL_W, "cellHeight": CELL_H,
            "anchor": {"x": ANCHOR_X, "y": ANCHOR_Y},
            "pixelsPerMeter": None,
            "facings": FACINGS,
            "states": {},
        }
        for state in STATES:
            sheet = Image.new("RGBA", (CELL_W * FRAMES, CELL_H * len(FACINGS)), (0, 0, 0, 0))
            rects = []
            for row, facing in enumerate(FACINGS):
                name = f"{pid}-{state}-{facing}"
                raw_name, mirror = source_for(pid, state, facing)
                src = RAW / f"{raw_name}.png"
                if not src.exists():
                    if raw_name not in missing:
                        missing.append(raw_name)
                    continue
                rgba = chroma_key(np.asarray(Image.open(src).convert("RGB")))
                frames = split_frames(rgba)
                info = {"heights": [], "widths": [], "clipped": [], "empty": [], "colors": []}
                for col, frame in enumerate(frames):
                    rects.append({"facing": facing, "index": col, "x": col * CELL_W, "y": row * CELL_H, "w": CELL_W, "h": CELL_H})
                    if frame is None:
                        info["empty"].append(col)
                        continue
                    cell, clipped = place(frame)
                    if mirror:
                        cell = ImageOps.mirror(cell)
                    sheet.alpha_composite(cell, (col * CELL_W, row * CELL_H))
                    info["heights"].append(int(frame.height))
                    info["widths"].append(int(frame.width))
                    info["colors"].append(color_signature(frame))
                    if clipped:
                        info["clipped"].append(col)
                metrics[name] = info
            out_dir = OUT / pid
            out_dir.mkdir(parents=True, exist_ok=True)
            file = out_dir / f"{state}.webp"
            sheet.save(file, "WEBP", quality=88, method=6, exact=True)
            table["states"][state] = {
                "file": f"{pid}/{state}.webp",
                "frames": FRAMES,
                "fps": FPS[state],
                "loop": state in LOOP,
                "width": sheet.width, "height": sheet.height,
                "bytes": file.stat().st_size,
                "rects": rects,
            }
            print(f"{pid}/{state}.webp {sheet.width}x{sheet.height} {file.stat().st_size // 1024}KB")
        (OUT / f"{pid}.json").write_text(json.dumps(table, indent=1), encoding="utf-8")
    METRICS.parent.mkdir(parents=True, exist_ok=True)
    METRICS.write_text(json.dumps(metrics, indent=1), encoding="utf-8")
    if missing:
        print("missing raw:", len(missing), " ".join(missing[:10]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
