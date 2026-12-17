"""處理球場素材：地板／牆面貼圖、背景畫、觀眾 sprite sheet、特效 sprite sheet。

用法：python art-src/process_court.py
輸入：art-src/raw/court-*.png
輸出：assets/art/court/*.webp、assets/art/court/court.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from process_players import chroma_key  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "art-src" / "raw"
OUT = ROOT / "assets" / "art" / "court"

TEXTURES = {
    "club-floor": (512, 512),
    "club-wall": (512, 512),
    "glass-floor": (512, 512),
    "club-backdrop": (1280, 853),
    "glass-backdrop": (1280, 853),
}
CROWD = ["crowd-a", "crowd-b"]
CROWD_GRID = (4, 4)
CROWD_CELL = (192, 128)
FX_GRID = (4, 2)
FX_CELL = (128, 128)
FX_NAMES = ["wall_mark", "dust_small", "dust_big", "sweat", "spark", "spark_big", "ball", "streak"]


def save_webp(img: Image.Image, path: Path) -> int:
    img.save(path, "WEBP", quality=88, method=6, exact=True)
    return path.stat().st_size


def fit_cells(rgba: np.ndarray, grid: tuple[int, int], cell: tuple[int, int], pad: int, align_bottom: bool) -> Image.Image:
    """把原圖切成等分格子，每格內容等比縮放置中到 cell 大小（同一張圖統一縮放倍率）。"""
    cols, rows = grid
    h, w = rgba.shape[:2]
    cw, ch = w // cols, h // rows
    crops = []
    for r in range(rows):
        for c in range(cols):
            tile = rgba[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw]
            ys, xs = np.nonzero(tile[..., 3] > 16)
            crops.append(None if ys.size == 0 else tile[ys.min():ys.max() + 1, xs.min():xs.max() + 1])
    max_w = max((c.shape[1] for c in crops if c is not None), default=1)
    max_h = max((c.shape[0] for c in crops if c is not None), default=1)
    scale = min((cell[0] - pad * 2) / max_w, (cell[1] - pad * 2) / max_h)
    sheet = Image.new("RGBA", (cell[0] * cols, cell[1] * rows), (0, 0, 0, 0))
    for i, crop in enumerate(crops):
        if crop is None:
            continue
        img = Image.fromarray(crop, "RGBA")
        img = img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)
        r, c = divmod(i, cols)
        x = c * cell[0] + (cell[0] - img.width) // 2
        y = r * cell[1] + (cell[1] - pad - img.height if align_bottom else (cell[1] - img.height) // 2)
        sheet.alpha_composite(img, (x, y))
    return sheet


def grid_entry(file: str, sheet: Image.Image, grid: tuple[int, int], cell: tuple[int, int], size: int) -> dict:
    return {
        "file": file, "cellWidth": cell[0], "cellHeight": cell[1], "cols": grid[0], "rows": grid[1],
        "width": sheet.width, "height": sheet.height, "bytes": size,
    }


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    table: dict = {"textures": {}, "crowd": [], "fx": None}
    for name, size in TEXTURES.items():
        src = RAW / f"court-{name}.png"
        if not src.exists():
            print("missing", src.name)
            continue
        img = Image.open(src).convert("RGB").resize(size, Image.LANCZOS)
        n = save_webp(img, OUT / f"{name}.webp")
        table["textures"][name] = {"file": f"court/{name}.webp", "width": size[0], "height": size[1], "bytes": n}
    for name in CROWD:
        src = RAW / f"court-{name}.png"
        if not src.exists():
            print("missing", src.name)
            continue
        sheet = fit_cells(chroma_key(np.asarray(Image.open(src).convert("RGB"))), CROWD_GRID, CROWD_CELL, 4, True)
        n = save_webp(sheet, OUT / f"{name}.webp")
        table["crowd"].append(grid_entry(f"court/{name}.webp", sheet, CROWD_GRID, CROWD_CELL, n))
    src = RAW / "court-fx.png"
    if src.exists():
        sheet = fit_cells(chroma_key(np.asarray(Image.open(src).convert("RGB"))), FX_GRID, FX_CELL, 6, False)
        n = save_webp(sheet, OUT / "fx.webp")
        table["fx"] = {**grid_entry("court/fx.webp", sheet, FX_GRID, FX_CELL, n), "names": FX_NAMES}
    else:
        print("missing", src.name)
    (OUT / "court.json").write_text(json.dumps(table, indent=1), encoding="utf-8")
    for k, v in table["textures"].items():
        print(k, v["bytes"] // 1024, "KB")
    for v in table["crowd"] + ([table["fx"]] if table["fx"] else []):
        print(v["file"], v["width"], "x", v["height"], v["bytes"] // 1024, "KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
