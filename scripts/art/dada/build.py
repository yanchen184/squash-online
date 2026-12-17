"""把 Codex 產的達達動作圖（3x3 格、洋紅底，第 9 格是站姿基準）做成像素風 sprite sheet。

步驟：去背 → 依格切出 9 個姿勢 → 以第 9 格站姿高度換算比例，縮到原生 72 px → 統一調色盤
（≤24 色含描邊）→ 重描 1 px 外框 → 腳底對到原生錨點 (44, 77) → 最近鄰放大 4 倍。

用法：python scripts/art/dada/build.py [--states idle run ...]
輸入：tmp/dada/raw/<state>-<facing>.png
輸出：assets/art/players/dada/<state>.webp、assets/art/players/dada.json、
      tmp/dada/native/<state>-<facing>-<i>.png（原生解析度，給檢查用）
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[3]
RAW = ROOT / "tmp" / "dada" / "raw"
NATIVE = ROOT / "tmp" / "dada" / "native"
OUT_DIR = ROOT / "assets" / "art" / "players" / "dada"
OUT_JSON = ROOT / "assets" / "art" / "players" / "dada.json"
PALETTE_JSON = Path(__file__).resolve().parent / "palette.json"

STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
FACINGS = ["back", "front", "left", "right"]
FPS = {"idle": 8, "run": 14, "shuffle": 12, "swing_fore": 16, "swing_back": 16,
       "lunge": 12, "dive": 12, "serve": 12, "celebrate": 10, "dejected": 6}
LOOP = {"idle", "run", "shuffle", "celebrate", "dejected"}

FRAMES = 8
GRID = 3
SCALE_UP = 4
NATIVE_W, NATIVE_H = 88, 80
ANCHOR_NX, ANCHOR_NY = 44, 77  # 原生格裡腳底那一列；放大後涵蓋 y 308–311，錨點 (176, 310)
STAND_H = 72
OUTLINE = (0x1B, 0x16, 0x26)
PALETTE_SIZE = 24
MIN_AREA = 400
FOOT_ROWS = 4  # 腳底中心＝最下面 4 列原生像素的左右範圍中點，check.py 用同一個定義


def background_mask(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    lo = np.minimum(r, b)
    return (lo > 110) & (g < lo * 0.65) & (np.abs(r - b) < 100)


def despill(rgb: np.ndarray) -> np.ndarray:
    """去掉洋紅底滲進角色的色偏：紅、藍兩通道都高於綠時，壓回綠的水準。"""
    out = rgb.astype(int)
    spill = np.clip(np.minimum(out[..., 0], out[..., 2]) - out[..., 1], 0, None)
    out[..., 0] -= spill
    out[..., 2] -= spill
    return out.clip(0, 255).astype(np.uint8)


def cut_cells(path: Path) -> dict[int, np.ndarray]:
    """回傳 格號 → 裁切後的 RGBA 陣列。"""
    raw = np.asarray(Image.open(path).convert("RGB"))
    fg = ~background_mask(raw)
    rgb = despill(raw)
    fg = ndimage.binary_opening(fg, iterations=1)
    merged = ndimage.binary_dilation(fg, iterations=5)
    labels, _ = ndimage.label(merged)
    h, w = fg.shape
    cells: dict[int, np.ndarray] = {}
    for i, sl in enumerate(ndimage.find_objects(labels), start=1):
        comp = (labels[sl] == i) & fg[sl]
        if comp.sum() < MIN_AREA:
            continue
        cy, cx = ndimage.center_of_mass(comp)
        cell = int((cy + sl[0].start) // (h / GRID)) * GRID + int((cx + sl[1].start) // (w / GRID))
        full = cells.setdefault(cell, np.zeros_like(fg))
        full[sl] |= comp
    out: dict[int, np.ndarray] = {}
    for cell, m in cells.items():
        ys, xs = np.nonzero(m)
        box = (ys.min(), ys.max() + 1, xs.min(), xs.max() + 1)
        a = (m * 255).astype(np.uint8)
        out[cell] = np.dstack([rgb, a])[box[0]:box[1], box[2]:box[3]]
    return out


def downscale(rgba: np.ndarray, scale: float) -> np.ndarray:
    img = Image.fromarray(rgba, "RGBA")
    w = max(1, round(img.width * scale))
    h = max(1, round(img.height * scale))
    small = np.asarray(img.convert("RGBa").resize((w, h), Image.Resampling.BOX).convert("RGBA")).copy()
    small[..., 3] = np.where(small[..., 3] >= 120, 255, 0)
    # 去掉孤立雜點
    alpha = small[..., 3] > 0
    labels, n = ndimage.label(alpha)
    if n:
        sizes = ndimage.sum(alpha, labels, range(1, n + 1))
        for i, s in enumerate(sizes, start=1):
            if s < 4:
                small[labels == i, 3] = 0
    small[small[..., 3] == 0, :3] = 0
    return small


def build_palette(frames: list[np.ndarray]) -> list[tuple[int, int, int]]:
    px = np.concatenate([f[..., :3][f[..., 3] > 0] for f in frames])
    # 很暗的像素都會變成描邊色，不佔調色盤
    keep = px.astype(int).sum(axis=1) > 150
    strip = Image.fromarray(px[keep].reshape(1, -1, 3), "RGB")
    q = strip.quantize(colors=PALETTE_SIZE - 1, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = q.getpalette()[: (PALETTE_SIZE - 1) * 3]
    colors = sorted({tuple(pal[i:i + 3]) for i in range(0, len(pal), 3)})
    return [OUTLINE] + [c for c in colors if c != OUTLINE]


def quantize(rgba: np.ndarray, palette: list[tuple[int, int, int]]) -> np.ndarray:
    a = rgba.copy()
    pal = np.array(palette, dtype=int)
    mask = a[..., 3] > 0
    px = a[..., :3][mask].astype(int)
    d = ((px[:, None, :] - pal[None, :, :]) ** 2).sum(axis=2)
    idx = d.argmin(axis=1)
    idx[px.sum(axis=1) <= 150] = 0
    a[..., :3][mask] = pal[idx].astype(np.uint8)
    return a


def outline(rgba: np.ndarray) -> np.ndarray:
    """不透明區塊最外一圈改成描邊色（4 鄰接碰到透明的像素）。"""
    a = rgba.copy()
    alpha = a[..., 3] > 0
    pad = np.pad(alpha, 1)
    inner = pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:]
    edge = alpha & ~inner
    a[edge, :3] = OUTLINE
    return a


def foot_x(rgba: np.ndarray) -> float:
    alpha = rgba[..., 3] > 0
    rows = np.nonzero(alpha.any(axis=1))[0]
    bottom = rows.max()
    band = alpha[max(0, bottom - FOOT_ROWS + 1): bottom + 1]
    xs = np.nonzero(band.any(axis=0))[0]
    return (xs.min() + xs.max() + 1) / 2


def overflow(rgba: np.ndarray) -> int:
    """依腳底對齊錨點後，超出原生格（四邊各留 1 px 空白）的像素數；0 表示放得下。"""
    alpha = rgba[..., 3] > 0
    ys, xs = np.nonzero(alpha)
    rgba = rgba[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]
    h, w = rgba.shape[:2]
    left = int(round(ANCHOR_NX - foot_x(rgba)))
    top = ANCHOR_NY + 1 - h
    return max(0, 1 - left, 1 - top, left + w - (NATIVE_W - 1))


def place(rgba: np.ndarray) -> np.ndarray:
    """腳底中心對到錨點放進原生格。呼叫前要先確認 overflow() == 0。"""
    alpha = rgba[..., 3] > 0
    ys, xs = np.nonzero(alpha)
    rgba = rgba[ys.min(): ys.max() + 1, xs.min(): xs.max() + 1]
    h, w = rgba.shape[:2]
    left = int(round(ANCHOR_NX - foot_x(rgba)))
    top = ANCHOR_NY + 1 - h
    canvas = np.zeros((NATIVE_H, NATIVE_W, 4), np.uint8)
    canvas[top: top + h, left: left + w] = rgba
    return canvas


def fit_frame(cell: np.ndarray, scale: float, palette, name: str, notes: list[str]) -> np.ndarray:
    """縮到原生尺寸並量化；超出原生格（多半是球拍）就整幀等比縮小到放得下，不裁切。"""
    factor = 1.0
    while True:
        frame = outline(quantize(downscale(cell, scale * factor), palette))
        if overflow(frame) == 0:
            break
        factor -= 0.01
        if factor < 0.5:
            raise SystemExit(f"{name}: 縮到一半仍放不進原生格")
    if factor < 1.0:
        notes.append(f"{name}: 超出原生格，整幀縮為 {factor:.2f} 倍")
    return place(frame)


def load_sheet(state: str, facing: str) -> tuple[list[np.ndarray], float] | None:
    path = RAW / f"{state}-{facing}.png"
    if not path.exists():
        return None
    cells = cut_cells(path)
    missing = [c for c in range(9) if c not in cells]
    if missing:
        raise SystemExit(f"{path.name}: 找不到格 {missing}")
    return [cells[i] for i in range(FRAMES)], STAND_H / cells[8].shape[0]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--states", nargs="*", default=STATES)
    ap.add_argument("--reuse-palette", action="store_true", help="沿用 palette.json，不重算")
    args = ap.parse_args()

    raw: dict[tuple[str, str], tuple[list[np.ndarray], float]] = {}
    for state in STATES:
        for facing in FACINGS:
            sheet = load_sheet(state, facing)
            if sheet is not None:
                raw[(state, facing)] = sheet
    if not raw:
        raise SystemExit("tmp/dada/raw 沒有任何動作圖")

    if args.reuse_palette and PALETTE_JSON.exists():
        palette = [tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) for c in json.loads(PALETTE_JSON.read_text())]
    else:
        palette = build_palette([downscale(c, sc) for cs, sc in raw.values() for c in cs])
        PALETTE_JSON.write_text(json.dumps(["#%02x%02x%02x" % c for c in palette], indent=1) + "\n")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    NATIVE.mkdir(parents=True, exist_ok=True)
    table = json.loads(OUT_JSON.read_text()) if OUT_JSON.exists() else {}
    states_out = table.get("states", {})
    warnings: list[str] = []
    for state in args.states:
        facings = [f for f in FACINGS if (state, f) in raw]
        if not facings:
            continue
        sheet = Image.new("RGBA", (NATIVE_W * SCALE_UP * FRAMES, NATIVE_H * SCALE_UP * len(facings)))
        rects = []
        for row, facing in enumerate(facings):
            cells, scale = raw[(state, facing)]
            for i, cell in enumerate(cells):
                name = f"{state}-{facing}-{i}"
                native = fit_frame(cell, scale, palette, name, warnings)
                Image.fromarray(native, "RGBA").save(NATIVE / f"{name}.png")
                big = Image.fromarray(native, "RGBA").resize(
                    (NATIVE_W * SCALE_UP, NATIVE_H * SCALE_UP), Image.Resampling.NEAREST)
                x, y = i * NATIVE_W * SCALE_UP, row * NATIVE_H * SCALE_UP
                sheet.paste(big, (x, y))
                rects.append({"facing": facing, "index": i, "x": x, "y": y,
                              "w": NATIVE_W * SCALE_UP, "h": NATIVE_H * SCALE_UP})
        path = OUT_DIR / f"{state}.webp"
        sheet.save(path, "WEBP", lossless=True, quality=100, method=6)
        states_out[state] = {"file": f"players/dada/{state}.webp", "frames": FRAMES, "fps": FPS[state],
                             "loop": state in LOOP, "width": sheet.width, "height": sheet.height,
                             "bytes": path.stat().st_size, "rects": rects}
        print(f"{state}: {facings} -> {path.relative_to(ROOT)} {sheet.size}")

    ordered = {s: states_out[s] for s in STATES if s in states_out}
    present = sorted({r["facing"] for s in ordered.values() for r in s["rects"]}, key=FACINGS.index)
    out = {"player": "dada", "cellWidth": NATIVE_W * SCALE_UP, "cellHeight": NATIVE_H * SCALE_UP,
           "anchor": {"x": ANCHOR_NX * SCALE_UP, "y": 310}, "pixelsPerMeter": None,
           "facings": present, "states": ordered}
    OUT_JSON.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    for w in warnings:
        print("NOTE", w)
    print(f"palette {len(palette)} colors")


if __name__ == "__main__":
    main()
