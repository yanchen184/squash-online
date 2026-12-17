"""把 Codex 產的吉米 2x4 綠幕幀圖量化成原生像素幀，最近鄰放大 4 倍，輸出 sprite sheet 與幀表。

用法：python scripts/art/jimmy/process.py
輸入：tmp/jimmy-raw/jimmy-<state>-<facing>.png（facing = back、front、right；left 由 right 鏡像）
輸出：assets/art/players/jimmy/<state>.webp（無損）、assets/art/players/jimmy.json、
      docs/characters/pixel/jimmy/preview.png
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from scipy.cluster.vq import kmeans2

ROOT = Path(__file__).resolve().parents[3]
RAW = ROOT / "tmp" / "jimmy-raw"
OUT = ROOT / "assets" / "art" / "players"
PREVIEW = ROOT / "docs" / "characters" / "pixel" / "jimmy" / "preview.png"

PID = "jimmy"
STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
FACINGS = ["back", "front", "left", "right"]
MIRROR_OF = {"left": "right"}
FRAMES = 8
GRID_COLS, GRID_ROWS = 4, 2

SCALE = 4
NATIVE_W, NATIVE_H = 88, 80
NATIVE_FEET_ROW = 77  # 放大後 308..311，錨點 y = 310
NATIVE_ANCHOR_X = 44
CELL_W, CELL_H = NATIVE_W * SCALE, NATIVE_H * SCALE
ANCHOR = {"x": 176, "y": 310}

OUTLINE = (0x1B, 0x16, 0x26)
PALETTE_SIZE = 24  # 含描邊
# 設定圖色票，當 k-means 初始中心，讓主色落在正確的色相上
SEED_COLORS = ["#24427A", "#3FC4E8", "#3A5FB0", "#1E2026", "#16171B", "#F3C99B", "#FFFFFF", "#C98E6A"]

# 每個狀態：用哪一幀量身高（median = 全部幀中位數）、該幀身體的原生像素高度
HEIGHT_REF = {
    "idle": ("median", 72), "run": ("median", 69), "shuffle": ("median", 66),
    "swing_fore": (0, 70), "swing_back": (0, 70), "lunge": (0, 70), "dive": (7, 70),
    "serve": (7, 70), "celebrate": ("median", 72), "dejected": ("median", 66),
}
FPS = {"idle": 8, "run": 14, "shuffle": 12, "swing_fore": 16, "swing_back": 16,
       "lunge": 12, "dive": 12, "serve": 12, "celebrate": 10, "dejected": 6}
LOOP = {"idle", "run", "shuffle", "celebrate", "dejected"}
RACKET_CYAN = np.array([0x3F, 0xC4, 0xE8])


def key_green(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(np.int32) for i in range(3))
    return ~((g - np.maximum(r, b) > 50) & (g > 120))


def split(mask: np.ndarray) -> list[tuple[slice, slice] | None]:
    """依連通元件重心分到 2x4 格，回傳每幀的遮罩。"""
    h, w = mask.shape
    labels, count = ndimage.label(mask, structure=np.ones((3, 3)))
    idx = np.arange(1, count + 1)
    sizes = ndimage.sum(mask, labels, idx)
    centers = ndimage.center_of_mass(mask, labels, idx)
    owner = np.full(count + 1, -1)
    for i, (size, (cy, cx)) in enumerate(zip(sizes, centers), start=1):
        if size >= 40:
            owner[i] = min(GRID_ROWS - 1, int(cy // (h / GRID_ROWS))) * GRID_COLS + min(GRID_COLS - 1, int(cx // (w / GRID_COLS)))
    return [owner[labels] == f for f in range(FRAMES)]


def body_height(rgb: np.ndarray, mask: np.ndarray) -> int:
    """去掉天青拍框後最大的連通塊高度（不把舉高的球拍算進身高）。"""
    cyan = np.abs(rgb.astype(np.int32) - RACKET_CYAN).sum(-1) < 90
    body = mask & ~cyan
    labels, count = ndimage.label(body)
    if count == 0:
        return int(mask.any(1).sum())
    biggest = 1 + int(np.argmax(ndimage.sum(body, labels, np.arange(1, count + 1))))
    rows = np.nonzero((labels == biggest).any(1))[0]
    return int(rows.max() - rows.min() + 1)


STRING_COLOR = np.array([0xD6, 0xE6, 0xEE])


def fill_racket_face(rgb: np.ndarray, mask: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """把拍框圍起來的綠幕洞（拍線縫隙）補成淺色拍面，縮圖後不會變成雜點。"""
    holes = ndimage.binary_fill_holes(mask) & ~mask
    labels, count = ndimage.label(holes)
    if count == 0:
        return rgb, mask
    cyan = np.abs(rgb.astype(np.int32) - RACKET_CYAN).sum(-1) < 120
    light = rgb.astype(np.int32).min(-1) > 150
    racket = (cyan | light) & mask
    near = ndimage.binary_dilation(racket, iterations=12)
    rgb, mask = rgb.copy(), mask.copy()
    for i, sl in enumerate(ndimage.find_objects(labels), start=1):
        hole = labels[sl] == i
        if near[sl][hole].mean() > 0.9:
            rgb[sl][hole] = STRING_COLOR
            mask[sl][hole] = True
    return rgb, mask


def downscale(rgb: np.ndarray, mask: np.ndarray, factor: float) -> tuple[np.ndarray, np.ndarray]:
    ys, xs = np.nonzero(mask)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    crop_rgb = rgb[y0:y1, x0:x1].astype(np.float32)
    crop_a = mask[y0:y1, x0:x1].astype(np.float32)
    w = max(1, round((x1 - x0) * factor))
    h = max(1, round((y1 - y0) * factor))
    a_small = np.asarray(Image.fromarray(crop_a * 255).convert("F").resize((w, h), Image.BOX)) / 255
    chans = [np.asarray(Image.fromarray(crop_rgb[..., c] * crop_a).resize((w, h), Image.BOX)) for c in range(3)]
    rgb_small = np.dstack(chans) / np.maximum(a_small, 1e-6)[..., None]
    return rgb_small.clip(0, 255), a_small > 0.5


def clean(mask: np.ndarray) -> np.ndarray:
    labels, count = ndimage.label(mask)
    if count == 0:
        return mask
    sizes = ndimage.sum(mask, labels, np.arange(1, count + 1))
    keep = np.zeros(count + 1, bool)
    keep[1:] = sizes >= 4
    return keep[labels]


def outline_of(mask: np.ndarray) -> np.ndarray:
    pad = np.pad(mask, 1)
    inner = pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:]
    return mask & ~inner


def load_frames(state: str, facing: str):
    src = RAW / f"{PID}-{state}-{facing}.png"
    if not src.exists():
        return None
    rgb = np.asarray(Image.open(src).convert("RGB"))
    masks = split(key_green(rgb))
    heights = [body_height(rgb, m) if m.sum() > 500 else 0 for m in masks]
    ref, target = HEIGHT_REF[state]
    valid = [h for h in heights if h]
    ref_h = float(np.median(valid)) if ref == "median" or not heights[ref] else heights[ref]
    factor = target / ref_h
    frames = []
    for m in masks:
        if m.sum() <= 500:
            frames.append(None)
            continue
        frgb, fm = fill_racket_face(rgb, m)
        frames.append(downscale(frgb, fm, factor))
    return frames


def build_palette(samples: np.ndarray) -> np.ndarray:
    seeds = np.array([[int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in SEED_COLORS], np.float32)
    rng = np.random.default_rng(7)
    extra = samples[rng.choice(len(samples), PALETTE_SIZE - 1 - len(seeds), replace=False)]
    centers, _ = kmeans2(samples, np.vstack([seeds, extra]), iter=30, minit="matrix", seed=7)
    return np.vstack([np.array(OUTLINE, np.float32), centers]).round().clip(0, 255)


def quantize(rgb: np.ndarray, palette: np.ndarray) -> np.ndarray:
    d = ((rgb[..., None, :] - palette[None, None]) ** 2).sum(-1)
    d[..., 0] += 900  # 內部像素不輕易被吸成描邊色
    return palette[d.argmin(-1)]


def compose(rgb_small: np.ndarray, mask_small: np.ndarray, palette: np.ndarray) -> tuple[np.ndarray, bool]:
    mask_small = clean(mask_small)
    q = quantize(rgb_small, palette)
    q[outline_of(mask_small)] = OUTLINE
    ys, xs = np.nonzero(mask_small)
    y0, y1 = ys.min(), ys.max() + 1
    band = mask_small[max(y0, y1 - 4):y1]
    fx = np.nonzero(band)[1]
    anchor_x = (fx.min() + fx.max()) / 2
    cell = np.zeros((NATIVE_H, NATIVE_W, 4), np.uint8)
    top = NATIVE_FEET_ROW + 1 - y1
    left = int(round(NATIVE_ANCHOR_X - anchor_x))
    clipped = False
    for y, x in zip(ys, xs):
        cy, cx = y + top, x + left
        if 0 <= cy < NATIVE_H and 0 <= cx < NATIVE_W:
            cell[cy, cx, :3] = q[y, x]
            cell[cy, cx, 3] = 255
        else:
            clipped = True
    return cell, clipped


def main() -> int:
    loaded = {(s, f): load_frames(s, f) for s in STATES for f in ("back", "front", "right")}
    samples = [r[m] for frames in loaded.values() if frames for fr in frames if fr for r, m in [fr]]
    palette = build_palette(np.vstack(samples).astype(np.float32))
    table = {"player": PID, "cellWidth": CELL_W, "cellHeight": CELL_H, "anchor": ANCHOR,
             "pixelsPerMeter": None, "facings": FACINGS, "states": {}}
    (OUT / PID).mkdir(parents=True, exist_ok=True)
    firsts: dict[tuple[str, str], np.ndarray] = {}
    report = []
    for state in STATES:
        if not any(loaded[(state, f)] for f in ("back", "front", "right")):
            report.append(f"{state}: 沒有原圖，靠 fallback")
            continue
        sheet = np.zeros((NATIVE_H * len(FACINGS), NATIVE_W * FRAMES, 4), np.uint8)
        rects = []
        for row, facing in enumerate(FACINGS):
            base = MIRROR_OF.get(facing, facing)
            frames = loaded[(state, base)]
            if not frames:
                continue
            for col, fr in enumerate(frames):
                if fr is None:
                    continue
                cell, clipped = compose(fr[0], fr[1], palette)
                if facing in MIRROR_OF:
                    cell = cell[:, ::-1]
                if clipped:
                    report.append(f"{state}/{facing}#{col} 超出格子被裁切")
                sheet[row * NATIVE_H:(row + 1) * NATIVE_H, col * NATIVE_W:(col + 1) * NATIVE_W] = cell
                rects.append({"facing": facing, "index": col, "x": col * CELL_W, "y": row * CELL_H, "w": CELL_W, "h": CELL_H})
                if col == 0:
                    firsts[(state, facing)] = cell
        big = Image.fromarray(sheet, "RGBA").resize((sheet.shape[1] * SCALE, sheet.shape[0] * SCALE), Image.NEAREST)
        file = OUT / PID / f"{state}.webp"
        big.save(file, "WEBP", lossless=True, quality=100, method=6, exact=True)
        table["states"][state] = {"file": f"players/{PID}/{state}.webp", "frames": FRAMES, "fps": FPS[state],
                                  "loop": state in LOOP, "width": big.width, "height": big.height,
                                  "bytes": file.stat().st_size, "rects": rects}
        print(f"{PID}/{state}.webp {big.width}x{big.height} {file.stat().st_size // 1024}KB")
    (OUT / f"{PID}.json").write_text(json.dumps(table, indent=1), encoding="utf-8")
    write_preview(firsts)
    for line in report:
        print(line)
    return 0


def write_preview(firsts: dict[tuple[str, str], np.ndarray]) -> None:
    label_h = 14
    W, H = NATIVE_W * len(STATES), (NATIVE_H + 2) * len(FACINGS) + label_h
    img = Image.new("RGBA", (W, H), (236, 238, 244, 255))
    draw = ImageDraw.Draw(img)
    for c, state in enumerate(STATES):
        draw.text((c * NATIVE_W + 2, 2), state, fill=(27, 22, 38, 255))
        for r, facing in enumerate(FACINGS):
            cell = firsts.get((state, facing))
            if cell is not None:
                img.alpha_composite(Image.fromarray(cell, "RGBA"), (c * NATIVE_W, label_h + r * (NATIVE_H + 2)))
    PREVIEW.parent.mkdir(parents=True, exist_ok=True)
    img.resize((W * 3, H * 3), Image.NEAREST).save(PREVIEW)
    print(f"preview -> {PREVIEW}")


if __name__ == "__main__":
    raise SystemExit(main())
