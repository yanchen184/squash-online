"""Turns the Codex frame sheets ($BAOBO_RAW/<state>-<facing>.png) into baobo's game sprite sheets.

Steps per frame: remove the magenta background, cut the 4x2 grid into 8 figures, scale to the
native pixel size, add a 1 px outline, quantize to one shared palette (<= 24 colours incl.
outline), put the feet on the anchor, then scale up 4x with nearest neighbour.

Output: assets/art/players/baobo/<state>.webp, assets/art/players/baobo.json,
docs/characters/pixel/baobo/preview.png
Usage: python scripts/art/baobo/build.py [raw_dir]
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
RAW = Path(sys.argv[1] if len(sys.argv) > 1 else os.environ.get("BAOBO_RAW", ROOT.parent / "baobo-raw"))
OUT_DIR = ROOT / "assets" / "art" / "players" / "baobo"
OUT_JSON = ROOT / "assets" / "art" / "players" / "baobo.json"
PREVIEW = ROOT / "docs" / "characters" / "pixel" / "baobo" / "preview.png"

PLAYER = "baobo"
SCALE = 4
NATIVE_W, NATIVE_H = 88, 80
ANCHOR_X, FOOT_ROW = 44, 77  # native; scaled anchor (176, 310)
STAND_H = 72
MAX_COLORS = 24
MIN_PART_RATIO = 0.03
OUTLINE = (0x1B, 0x16, 0x26)
GRID_COLS, GRID_ROWS = 4, 2

FACINGS = ["back", "front", "right"]
STATES = {
    # name: (fps, loop, body height relative to a 72 px standing pose, measured as the frames' median)
    "idle": (8, True, 0.90),
    "run": (14, True, 0.90),
    "shuffle": (12, True, 0.88),
    "swing_fore": (16, False, 0.97),
    "swing_back": (16, False, 0.97),
    "lunge": (12, False, 0.74),
    "dive": (12, False, None),
    "serve": (12, False, 1.05),
    "celebrate": (10, True, 1.05),
    "dejected": (6, True, 0.93),
}


def background_mask(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    lo = np.minimum(r, b)
    return (lo - g > 55) & (np.abs(r - b) < 110)


def cut_frames(path: Path) -> list[tuple[np.ndarray, np.ndarray]]:
    """Returns 8 (rgb, mask) crops ordered left-to-right, top-to-bottom."""
    rgb = np.asarray(Image.open(path).convert("RGB"))
    fg = ~background_mask(rgb)
    fg = ndimage.binary_opening(fg, iterations=1)
    labels, _ = ndimage.label(ndimage.binary_dilation(fg, iterations=5))
    h, w = fg.shape
    parts: dict[int, list[tuple[int, tuple[slice, slice], np.ndarray]]] = {}
    for i, sl in enumerate(ndimage.find_objects(labels), start=1):
        comp = (labels[sl] == i) & fg[sl]
        area = int(comp.sum())
        if area < 200:
            continue
        cy, cx = ndimage.center_of_mass(comp)
        cell = int((cy + sl[0].start) // (h / GRID_ROWS)) * GRID_COLS + int((cx + sl[1].start) // (w / GRID_COLS))
        parts.setdefault(cell, []).append((area, sl, comp))
    cells: dict[int, np.ndarray] = {}
    for cell, items in parts.items():
        # The game draws its own ball, so loose specks such as a drawn ball are dropped.
        largest = max(a for a, _, _ in items)
        for area, sl, comp in items:
            if area >= largest * MIN_PART_RATIO:
                cells.setdefault(cell, np.zeros_like(fg))[sl] |= comp
    if sorted(cells) != list(range(GRID_COLS * GRID_ROWS)):
        raise ValueError(f"{path.name}: found cells {sorted(cells)}")
    out = []
    for c in range(GRID_COLS * GRID_ROWS):
        m = cells[c]
        ys, xs = np.nonzero(m)
        sl = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
        out.append((rgb[sl], m[sl]))
    return out


def downscale(idx: np.ndarray, s: float) -> np.ndarray:
    """Majority-vote downscale of a palette-index image (-1 = transparent). Returns native indices."""
    h, w = idx.shape
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    ty = np.minimum((np.arange(h) * nh) // h, nh - 1)
    tx = np.minimum((np.arange(w) * nw) // w, nw - 1)
    target = (ty[:, None] * nw + tx[None, :]).ravel()
    k = MAX_COLORS + 1
    votes = np.bincount(target * k + (idx.ravel() + 1), minlength=nh * nw * k).reshape(nh * nw, k)
    fg = votes[:, 1:].sum(axis=1)
    out = votes[:, 1:].argmax(axis=1)
    out[fg * 2 < votes.sum(axis=1)] = -1
    return out.reshape(nh, nw)


def to_index(rgb: np.ndarray, mask: np.ndarray, pal: np.ndarray) -> np.ndarray:
    idx = np.full(mask.shape, -1, np.int16)
    px = rgb[mask].astype(np.int32)
    best = np.zeros(len(px), np.int16)
    bestd = np.full(len(px), 1 << 30)
    for i, c in enumerate(pal.astype(np.int32)):
        d = ((px - c) ** 2).sum(axis=1)
        better = d < bestd
        best[better], bestd[better] = i, d[better]
    idx[mask] = best
    return idx


def to_rgba(idx: np.ndarray, pal: np.ndarray) -> np.ndarray:
    a = np.zeros(idx.shape + (4,), np.uint8)
    solid = idx >= 0
    a[solid, :3] = pal[idx[solid]]
    a[solid, 3] = 255
    return a


def frame_scale(frames: list[tuple[np.ndarray, np.ndarray]], ratio: float) -> float:
    heights = sorted(m.shape[0] for _, m in frames)
    return (STAND_H - 2) * ratio / heights[len(heights) // 2]


def add_outline(a: np.ndarray) -> np.ndarray:
    a = np.pad(a, ((1, 1), (1, 1), (0, 0)))
    solid = a[..., 3] > 0
    filled = ndimage.binary_fill_holes(solid)
    ring = ndimage.binary_dilation(filled, structure=ndimage.generate_binary_structure(2, 1)) & ~filled
    a[ring, :3] = OUTLINE
    a[ring, 3] = 255
    return a


def drop_specks(a: np.ndarray) -> np.ndarray:
    solid = a[..., 3] > 0
    labels, n = ndimage.label(solid, structure=np.ones((3, 3)))
    sizes = ndimage.sum(solid, labels, range(1, n + 1))
    for i, size in enumerate(sizes, start=1):
        if size < 6:
            a[labels == i, 3] = 0
    return a


def build_palette(frames: list[tuple[np.ndarray, np.ndarray]]) -> np.ndarray:
    rng = np.random.default_rng(0)
    px = np.concatenate([rgb[m] for rgb, m in frames])
    px = px[rng.choice(len(px), size=min(len(px), 600_000), replace=False)]
    far = np.abs(px.astype(int) - OUTLINE).sum(axis=1) > 90
    strip = Image.fromarray(px[far].reshape(1, -1, 3), "RGB")
    q = strip.quantize(colors=MAX_COLORS - 1, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = np.array(q.getpalette()[: (MAX_COLORS - 1) * 3]).reshape(-1, 3)
    return np.vstack([np.array(OUTLINE), pal]).astype(np.uint8)


def quantize(a: np.ndarray, pal: np.ndarray) -> np.ndarray:
    out = a.copy()
    solid = out[..., 3] > 0
    px = out[..., :3][solid].astype(int)
    d = ((px[:, None, :] - pal[None, :, :].astype(int)) ** 2).sum(axis=2)
    out[..., :3][solid] = pal[d.argmin(axis=1)]
    out[~solid] = 0
    return out


def place(a: np.ndarray, state: str) -> tuple[np.ndarray, int]:
    """Puts a native frame in an 88x80 cell with its feet on the anchor. Returns (cell, clipped px)."""
    solid = a[..., 3] > 0
    ys, xs = np.nonzero(solid)
    a = a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    solid = a[..., 3] > 0
    h, w = solid.shape
    if state == "dive":
        foot_x = w / 2
    else:
        band = solid[int(h * 0.8):]
        foot_x = float(np.nonzero(band)[1].mean())
    x0 = round(ANCHOR_X - foot_x)
    x0 = min(max(x0, NATIVE_W - w), 0) if w > NATIVE_W else min(max(x0, 0), NATIVE_W - w)
    y0 = FOOT_ROW + 1 - h
    cell = np.zeros((NATIVE_H, NATIVE_W, 4), np.uint8)
    sy0, sx0 = max(0, -y0), max(0, -x0)
    dy0, dx0 = max(0, y0), max(0, x0)
    hh, ww = min(h - sy0, NATIVE_H - dy0), min(w - sx0, NATIVE_W - dx0)
    cell[dy0:dy0 + hh, dx0:dx0 + ww] = a[sy0:sy0 + hh, sx0:sx0 + ww]
    clipped = int(solid.sum() - (cell[..., 3] > 0).sum())
    return cell, clipped


def main() -> None:
    raw: dict[tuple[str, str], list[tuple[np.ndarray, np.ndarray]]] = {}
    scales: dict[tuple[str, str], float] = {}
    for state, (_, _, ratio) in STATES.items():
        for facing in FACINGS:
            p = RAW / f"{state}-{facing}.png"
            if not p.exists():
                continue
            raw[(state, facing)] = cut_frames(p)
            if ratio is not None:
                scales[(state, facing)] = frame_scale(raw[(state, facing)], ratio)
    mean_scale = float(np.mean(list(scales.values())))
    pal = build_palette([f for fs in raw.values() for f in fs])
    native: dict[tuple[str, str], list[np.ndarray]] = {}
    for key, frames in raw.items():
        s = scales.get(key, mean_scale)
        native[key] = [drop_specks(add_outline(to_rgba(downscale(to_index(rgb, m, pal), s), pal))) for rgb, m in frames]

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    cw, ch = NATIVE_W * SCALE, NATIVE_H * SCALE
    table = {
        "player": PLAYER, "cellWidth": cw, "cellHeight": ch,
        "anchor": {"x": ANCHOR_X * SCALE, "y": round((FOOT_ROW + 0.5) * SCALE)},
        "pixelsPerMeter": None, "facings": [], "states": {},
    }
    facings_seen: set[str] = set()
    preview_cells = []
    for state, (fps, loop, _) in STATES.items():
        rows = [f for f in FACINGS if (state, f) in native]
        if not rows:
            # The renderer reads every state's timing, so undrawn states stay listed with no rects.
            table["states"][state] = {
                "file": f"players/{PLAYER}/{state}.webp", "frames": 8, "fps": fps, "loop": loop,
                "width": 0, "height": 0, "bytes": 0, "rects": [],
            }
            continue
        sheet = np.zeros((ch * len(rows), cw * 8, 4), np.uint8)
        rects = []
        for r, facing in enumerate(rows):
            facings_seen.add(facing)
            for i, frame in enumerate(native[(state, facing)]):
                cell, clipped = place(quantize(frame, pal), state)
                if clipped:
                    print(f"  {state}/{facing}/{i}: clipped {clipped} px")
                big = cell.repeat(SCALE, axis=0).repeat(SCALE, axis=1)
                sheet[r * ch:(r + 1) * ch, i * cw:(i + 1) * cw] = big
                rects.append({"facing": facing, "index": i, "x": i * cw, "y": r * ch, "w": cw, "h": ch})
                if i == 0:
                    preview_cells.append((state, facing, big))
        path = OUT_DIR / f"{state}.webp"
        Image.fromarray(sheet, "RGBA").save(path, lossless=True, quality=100, method=6)
        table["states"][state] = {
            "file": f"players/{PLAYER}/{state}.webp", "frames": 8, "fps": fps, "loop": loop,
            "width": sheet.shape[1], "height": sheet.shape[0], "bytes": path.stat().st_size, "rects": rects,
        }
        print(f"{state}: {rows} {path.stat().st_size} bytes")
    table["facings"] = [f for f in FACINGS if f in facings_seen]
    OUT_JSON.write_text(json.dumps(table, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    states = [s for s in STATES if any((s, f) in native for f in FACINGS)]
    prev = Image.new("RGBA", (cw * len(states), ch * len(FACINGS)), (58, 64, 78, 255))
    for state, facing, big in preview_cells:
        prev.alpha_composite(Image.fromarray(big, "RGBA"), (states.index(state) * cw, FACINGS.index(facing) * ch))
    PREVIEW.parent.mkdir(parents=True, exist_ok=True)
    prev.save(PREVIEW)
    print("palette", len(pal), "colours; preview", PREVIEW)


if __name__ == "__main__":
    main()
