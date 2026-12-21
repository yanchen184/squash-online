"""Converts the repo pixel art (assets/art) into the lobby portraits and the Unity court textures.

Player sheets are drawn in 4x4 pixel blocks, so they are downscaled 4x without loss.
Usage: python unity/tools/art/convert.py   (from the repo root)
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / "assets" / "art"
DST = ROOT / "unity" / "Assets" / "Resources"
PORTRAITS = ROOT / "unity" / "Assets" / "WebGLTemplates" / "WallRally" / "portraits"
PLAYERS = ["baobo", "dada", "jimmy", "xiaobai"]
COURT = ["club-floor", "club-wall"]
SCALE = 4


def downscale(src: Path) -> Image.Image:
    im = np.array(Image.open(src).convert("RGBA"))
    small = im[::SCALE, ::SCALE]
    if not (small.repeat(SCALE, 0).repeat(SCALE, 1)[: im.shape[0], : im.shape[1]] == im).all():
        sys.exit(f"{src} is not drawn in {SCALE}x{SCALE} blocks")
    return Image.fromarray(small)


def write_portrait(pid: str) -> None:
    """First front-facing idle cell, trimmed to its opaque pixels and enlarged 3x for the page UI."""
    table = json.loads((SRC / "players" / f"{pid}.json").read_text(encoding="utf-8"))
    idle = table["states"]["idle"]
    cw, ch = table["cellWidth"] // SCALE, table["cellHeight"] // SCALE
    rows = sorted({(r["y"], r["facing"]) for r in idle["rects"]})
    row = [f for _, f in rows].index("front")
    cell = downscale(SRC / idle["file"]).crop((0, row * ch, cw, (row + 1) * ch))
    cell = cell.crop(cell.getbbox())
    PORTRAITS.mkdir(parents=True, exist_ok=True)
    cell.resize((cell.width * 3, cell.height * 3), Image.NEAREST).save(PORTRAITS / f"{pid}.png", optimize=True)


def main() -> None:
    for pid in PLAYERS:
        write_portrait(pid)
    (DST / "Court").mkdir(parents=True, exist_ok=True)
    for name in COURT:
        Image.open(SRC / "court" / f"{name}.webp").convert("RGBA").save(DST / "Court" / f"{name}.png", optimize=True)


if __name__ == "__main__":
    main()
