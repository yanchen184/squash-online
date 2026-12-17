"""把 Codex 產的小白像素動作圖（2x4 格、綠幕）量化成原生像素幀，打包成遊戲幀表。

流程：綠幕去背 → 依格子切出 8 幀 → 全角色共用色盤（≤24 色，含描邊 #1B1626）
→ 以眾數縮到原生格 88x80（站姿高 STAND_H）→ 補 1 px 外描邊 → 最近鄰放大 4 倍成 352x320。

用法：python scripts/art/xiaobai/process.py
輸入：$XIAOBAI_RAW/<state>-<facing>.png（預設 %TEMP%/solosquash/xiaobai-raw）
輸出：assets/art/players/xiaobai/<state>.webp、assets/art/players/xiaobai.json、
      docs/characters/pixel/xiaobai/preview.png、docs/characters/pixel/xiaobai/palette.json
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[3]
RAW = Path(os.environ.get("XIAOBAI_RAW", Path(os.environ.get("TEMP", "/tmp")) / "solosquash" / "xiaobai-raw"))
OUT = ROOT / "assets" / "art" / "players"
DOC = ROOT / "docs" / "characters" / "pixel" / "xiaobai"
PID = "xiaobai"

STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
FACINGS = ["back", "front", "left", "right"]
FRAMES = 8
GRID_COLS, GRID_ROWS = 4, 2

SCALE = 4
NATIVE_W, NATIVE_H = 88, 80
CELL_W, CELL_H = NATIVE_W * SCALE, NATIVE_H * SCALE
ANCHOR_X, ANCHOR_Y = CELL_W // 2, CELL_H - 10
FOOT_ROW = ANCHOR_Y // SCALE  # 原生格中雙腳最底一列（放大後 308~311）
STAND_H = 74  # 原生站姿高（含描邊）
MAX_COLORS = 24
OUTLINE = (0x1B, 0x16, 0x26)
MIN_COMPONENT = 60

FPS = {
    "idle": 8, "run": 14, "shuffle": 12, "swing_fore": 16, "swing_back": 16,
    "lunge": 12, "dive": 12, "serve": 12, "celebrate": 10, "dejected": 6,
}
LOOP = {"idle", "run", "shuffle", "celebrate", "dejected"}
# 這些原圖不採用，改用右側鏡像（例：生圖把朝左畫成朝右）
SKIP_RAW: set[str] = set(filter(None, os.environ.get("XIAOBAI_SKIP", "").split(",")))


def key_mask(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(np.int32) for i in range(3))
    green = (g - np.maximum(r, b) > 45) & (g > 110)
    return ~green


def split_frames(rgb: np.ndarray) -> list[tuple[np.ndarray, np.ndarray] | None]:
    """回傳每格 (rgb 裁切, 實心遮罩)；空格為 None。"""
    h, w = rgb.shape[:2]
    cw, ch = w / GRID_COLS, h / GRID_ROWS
    solid = key_mask(rgb)
    solid = ndimage.binary_opening(solid, structure=np.ones((3, 3)))
    labels, count = ndimage.label(solid, structure=np.ones((3, 3)))
    if count == 0:
        return [None] * FRAMES
    idx = np.arange(1, count + 1)
    sizes = ndimage.sum(solid, labels, idx)
    centers = ndimage.center_of_mass(solid, labels, idx)
    owner = np.full(count + 1, -1, dtype=np.int32)
    for i, (size, (cy, cx)) in enumerate(zip(sizes, centers), start=1):
        if size < MIN_COMPONENT:
            continue
        owner[i] = min(GRID_ROWS - 1, int(cy // ch)) * GRID_COLS + min(GRID_COLS - 1, int(cx // cw))
    frames: list[tuple[np.ndarray, np.ndarray] | None] = []
    for f in range(FRAMES):
        mask = owner[labels] == f
        if mask.sum() < 500:
            frames.append(None)
            continue
        ys, xs = np.nonzero(mask)
        y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
        frames.append((rgb[y0:y1, x0:x1], mask[y0:y1, x0:x1]))
    return frames


def build_palette(samples: list[np.ndarray]) -> np.ndarray:
    """所有幀的實心像素做中位切割，留 MAX_COLORS-1 色，再把最暗、接近描邊的色併成描邊色。"""
    px = np.concatenate(samples, axis=0)
    rng = np.random.default_rng(0)
    if len(px) > 400_000:
        px = px[rng.choice(len(px), 400_000, replace=False)]
    side = int(np.ceil(np.sqrt(len(px))))
    pad = np.zeros((side * side - len(px), 3), dtype=np.uint8) + px[0]
    img = Image.fromarray(np.concatenate([px, pad]).reshape(side, side, 3), "RGB")
    q = img.quantize(colors=MAX_COLORS - 1, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = np.array(q.getpalette()[: (MAX_COLORS - 1) * 3], dtype=np.int32).reshape(-1, 3)
    pal = np.unique(pal, axis=0)
    pal = np.array([c for c in pal if np.abs(c - np.array(OUTLINE)).sum() > 24], dtype=np.int32)
    return np.vstack([np.array(OUTLINE, dtype=np.int32), pal])


def nearest_index(rgb: np.ndarray, pal: np.ndarray) -> np.ndarray:
    flat = rgb.reshape(-1, 3).astype(np.int32)
    d = ((flat[:, None, :] - pal[None, :, :]) ** 2).sum(-1)
    return d.argmin(1).reshape(rgb.shape[:2])


def downsample(rgb: np.ndarray, mask: np.ndarray, s: float, pal: np.ndarray) -> np.ndarray:
    """以眾數把 (rgb, mask) 縮成原生像素；回傳色盤索引，-1 為透明。"""
    h, w = mask.shape
    th, tw = max(1, round(h * s)), max(1, round(w * s))
    ty = np.minimum((np.arange(h) * th // h), th - 1)
    tx = np.minimum((np.arange(w) * tw // w), tw - 1)
    cell = (ty[:, None] * tw + tx[None, :]).ravel()
    k = len(pal)
    idx = nearest_index(rgb, pal).ravel()
    solid = mask.ravel()
    total = np.bincount(cell, minlength=th * tw)
    filled = np.bincount(cell[solid], minlength=th * tw)
    hist = np.bincount(cell[solid] * k + idx[solid], minlength=th * tw * k).reshape(th * tw, k)
    out = hist.argmax(1)
    out[filled * 2 < total] = -1
    return out.reshape(th, tw)


def add_outline(ix: np.ndarray) -> np.ndarray:
    """透明邊外圍補 1 px 描邊（只在相鄰的實心像素不是描邊色時補）。"""
    solid = ix >= 0
    padded = np.pad(ix, 1, constant_values=-1)
    psolid = padded >= 0
    out = padded.copy()
    nb_non_outline = np.zeros_like(psolid)
    for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        sh = np.roll(np.roll(padded, dy, 0), dx, 1)
        nb_non_outline |= sh > 0
    out[(~psolid) & nb_non_outline] = 0
    del solid
    return out


def feet_center(ix: np.ndarray) -> float:
    rows = np.nonzero((ix >= 0).any(1))[0]
    bottom = rows.max()
    band = ix[max(0, bottom - 3): bottom + 1] >= 0
    xs = np.nonzero(band.any(0))[0]
    return (xs.min() + xs.max()) / 2


def place(ix: np.ndarray) -> np.ndarray | None:
    """把原生幀放進 88x80 格：雙腳最底一列在 FOOT_ROW，腳中心在格子中線。"""
    rows = np.nonzero((ix >= 0).any(1))[0]
    cols = np.nonzero((ix >= 0).any(0))[0]
    ix = ix[rows.min(): rows.max() + 1, cols.min(): cols.max() + 1]
    h, w = ix.shape
    top = FOOT_ROW + 1 - h
    left = int(round(NATIVE_W / 2 - 0.5 - feet_center(ix)))
    left = min(max(left, 0), NATIVE_W - w)
    if top < 0 or w > NATIVE_W:
        return None
    cell = np.full((NATIVE_H, NATIVE_W), -1, dtype=np.int32)
    cell[top: top + h, left: left + w] = ix
    return cell


def render(cell: np.ndarray, pal: np.ndarray) -> Image.Image:
    rgba = np.zeros((*cell.shape, 4), dtype=np.uint8)
    solid = cell >= 0
    rgba[solid, :3] = pal[cell[solid]]
    rgba[solid, 3] = 255
    return Image.fromarray(rgba, "RGBA").resize((CELL_W, CELL_H), Image.NEAREST)


def frame_cell(rgb: np.ndarray, mask: np.ndarray, s: float, pal: np.ndarray) -> np.ndarray:
    """縮圖、描邊、放進格子；太大放不下就逐步縮小。"""
    for shrink in np.linspace(1.0, 0.6, 21):
        ix = add_outline(downsample(rgb, mask, s * shrink, pal))
        cell = place(ix)
        if cell is not None:
            return cell
    raise RuntimeError("frame too large")


def source_for(state: str, facing: str) -> tuple[Path | None, bool]:
    own = RAW / f"{state}-{facing}.png"
    if own.exists() and own.stem not in SKIP_RAW:
        return own, False
    other = {"left": "right", "right": "left"}.get(facing)
    if other:
        alt = RAW / f"{state}-{other}.png"
        if alt.exists() and alt.stem not in SKIP_RAW:
            return alt, True
    return None, False


def main() -> int:
    loaded: dict[str, list] = {}
    samples = []
    for state in STATES:
        for facing in FACINGS:
            src = RAW / f"{state}-{facing}.png"
            if not src.exists() or src.stem in SKIP_RAW:
                continue
            frames = split_frames(np.asarray(Image.open(src).convert("RGB")))
            loaded[src.stem] = frames
            for fr in frames:
                if fr is not None:
                    samples.append(fr[0][fr[1]])
    if not loaded:
        print("no raw images in", RAW)
        return 1
    pal = build_palette(samples)
    print(f"palette {len(pal)} colours")

    out_dir = OUT / PID
    out_dir.mkdir(parents=True, exist_ok=True)
    DOC.mkdir(parents=True, exist_ok=True)
    table = {
        "player": PID, "cellWidth": CELL_W, "cellHeight": CELL_H,
        "anchor": {"x": ANCHOR_X, "y": ANCHOR_Y}, "pixelsPerMeter": None,
        "facings": FACINGS, "states": {},
    }
    firsts: dict[tuple[str, str], Image.Image] = {}
    missing = []
    for state in STATES:
        sheet = Image.new("RGBA", (CELL_W * FRAMES, CELL_H * len(FACINGS)), (0, 0, 0, 0))
        rects = []
        drawn = 0
        for row, facing in enumerate(FACINGS):
            src, mirror = source_for(state, facing)
            if src is None or src.stem not in loaded:
                missing.append(f"{state}-{facing}")
                continue
            frames = loaded[src.stem]
            ref = [fr[1].shape[0] for fr in (frames[0], frames[-1]) if fr is not None]
            if not ref:
                missing.append(f"{state}-{facing}")
                continue
            s = (STAND_H - 2) / float(np.mean(ref))
            for col, fr in enumerate(frames):
                if fr is None:
                    continue
                img = render(frame_cell(fr[0], fr[1], s, pal), pal)
                if mirror:
                    img = ImageOps.mirror(img)
                sheet.alpha_composite(img, (col * CELL_W, row * CELL_H))
                rects.append({"facing": facing, "index": col, "x": col * CELL_W, "y": row * CELL_H, "w": CELL_W, "h": CELL_H})
                if col == 0:
                    firsts[(state, facing)] = img
            drawn += 1
        if drawn < len(FACINGS):
            (out_dir / f"{state}.webp").unlink(missing_ok=True)
            firsts = {k: v for k, v in firsts.items() if k[0] != state}
            continue
        file = out_dir / f"{state}.webp"
        sheet.save(file, "WEBP", lossless=True, quality=100, method=6, exact=True)
        table["states"][state] = {
            "file": f"players/{PID}/{state}.webp", "frames": FRAMES, "fps": FPS[state],
            "loop": state in LOOP, "width": sheet.width, "height": sheet.height,
            "bytes": file.stat().st_size, "rects": rects,
        }
        print(f"{PID}/{state}.webp {sheet.width}x{sheet.height} {file.stat().st_size // 1024}KB rows={drawn}")
    (OUT / f"{PID}.json").write_text(json.dumps(table, indent=1), encoding="utf-8")
    (DOC / "palette.json").write_text(json.dumps(["#%02X%02X%02X" % tuple(c) for c in pal], indent=1), encoding="utf-8")
    write_preview(firsts)
    if missing:
        print("missing:", " ".join(missing))
    return 0


def write_preview(firsts: dict[tuple[str, str], Image.Image]) -> None:
    states = [s for s in STATES if any((s, f) in firsts for f in FACINGS)]
    cw, ch, label = CELL_W // 2, CELL_H // 2, 18
    img = Image.new("RGBA", (cw * len(states) + 60, (ch + label) * len(FACINGS)), (232, 234, 240, 255))
    d = ImageDraw.Draw(img)
    for r, facing in enumerate(FACINGS):
        y = r * (ch + label)
        d.text((4, y + ch // 2), facing, fill=(27, 22, 38, 255))
        for c, state in enumerate(states):
            x = 60 + c * cw
            if r == 0:
                pass
            d.text((x + 4, y + 2), state, fill=(27, 22, 38, 255))
            fr = firsts.get((state, facing))
            if fr is not None:
                img.alpha_composite(fr.resize((cw, ch), Image.NEAREST), (x, y + label))
    img.save(DOC / "preview.png")


if __name__ == "__main__":
    sys.exit(main())
