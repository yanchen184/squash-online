"""量測 sheet 每格的頭部水平位置與腳底基準線（單位：成品像素，cell 88×80）。

頭部 = 最暗色（頭髮與外框同色）遮罩侵蝕 1 格後（細外框消失、留下頭髮），最上方 8 列的重心。
腳底 = 該格最低的不透明列。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

UPSCALE = 4
CELL_W, CELL_H = 88, 80
DARKEST = np.array([27, 22, 38])


def cells(sheet: Path, rects: list[dict]) -> dict[tuple[str, int], np.ndarray]:
    a = np.array(Image.open(sheet).convert("RGBA"))
    out = {}
    for r in rects:
        c = a[r["y"]:r["y"] + r["h"], r["x"]:r["x"] + r["w"]][::UPSCALE, ::UPSCALE]
        out[(r["facing"], r["index"])] = c
    return out


HEAD_ROWS = 8


def head_x(c: np.ndarray) -> tuple[float, float] | None:
    dark = (c[..., 3] > 0) & (np.abs(c[..., :3].astype(int) - DARKEST).sum(-1) < 12)
    core = ndimage.binary_erosion(dark)
    rows = np.nonzero(core.any(1))[0]
    if rows.size == 0:
        return None
    ys, xs = np.nonzero(core[rows.min():rows.min() + HEAD_ROWS])
    return float(xs.mean()), float(ys.mean() + rows.min())


def foot_y(c: np.ndarray) -> int:
    rows = np.nonzero((c[..., 3] > 0).any(1))[0]
    return int(rows.max())


def measure(sheet: Path, rects: list[dict]) -> dict:
    cs = cells(sheet, rects)
    by_facing: dict[str, dict] = {}
    for (facing, i), c in sorted(cs.items()):
        h = head_x(c)
        by_facing.setdefault(facing, {"head": [], "foot": []})
        by_facing[facing]["head"].append(h)
        by_facing[facing]["foot"].append(foot_y(c))
    return by_facing


def overlay(sheet: Path, rects: list[dict], out: Path) -> None:
    cs = cells(sheet, rects)
    facings = sorted({f for f, _ in cs})
    n = max(i for _, i in cs) + 1
    img = Image.new("RGBA", (CELL_W * n * 3, CELL_H * len(facings) * 3), (120, 140, 120, 255))
    for (facing, i), c in cs.items():
        tile = Image.fromarray(c).resize((CELL_W * 3, CELL_H * 3), Image.NEAREST)
        x0, y0 = i * CELL_W * 3, facings.index(facing) * CELL_H * 3
        img.alpha_composite(tile, (x0, y0))
        d = ImageDraw.Draw(img)
        h = head_x(c)
        if h:
            hx, hy = x0 + h[0] * 3, y0 + h[1] * 3
            d.ellipse([hx - 4, hy - 4, hx + 4, hy + 4], outline=(255, 0, 0), width=2)
        fy = y0 + foot_y(c) * 3
        d.line([x0, fy, x0 + CELL_W * 3, fy], fill=(255, 0, 255))
    img.save(out)


def main() -> None:
    meta_path, sheet_dir, anim, out_dir = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], Path(sys.argv[4])
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    st = meta["states"][anim]
    sheet = sheet_dir / st["file"].split("/")[-1]
    rects = st["rects"]
    res = measure(sheet, rects)
    overlay(sheet, rects, out_dir / f"overlay-{out_dir.name}-{anim}.png")
    print(json.dumps(res))


if __name__ == "__main__":
    main()
