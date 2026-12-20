"""Converts the repo pixel art (assets/art) into Unity Resources.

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


def convert_player(pid: str) -> None:
    table = json.loads((SRC / "players" / f"{pid}.json").read_text(encoding="utf-8"))
    out = DST / "Players" / pid
    out.mkdir(parents=True, exist_ok=True)
    states = {}
    for name, sheet in table["states"].items():
        downscale(SRC / sheet["file"]).save(out / f"{name}.png", optimize=True)
        rows = sorted({(r["y"], r["facing"]) for r in sheet["rects"]})
        states[name] = {
            "frames": sheet["frames"], "fps": sheet["fps"], "loop": sheet["loop"],
            "rows": [f for _, f in rows],
        }
    meta = {
        "cellWidth": table["cellWidth"] // SCALE, "cellHeight": table["cellHeight"] // SCALE,
        "anchorX": table["anchor"]["x"] / SCALE, "anchorY": table["anchor"]["y"] / SCALE,
        "pixelsPerMeter": 152 / SCALE,
        "states": [{"name": k, **v} for k, v in states.items()],
    }
    (DST / "Players" / f"{pid}.json").write_text(json.dumps(meta), encoding="utf-8")
    front = states["idle"]["rows"].index("front")
    write_portrait(pid, out / "idle.png", meta["cellWidth"], meta["cellHeight"], front)


def write_portrait(pid: str, idle: Path, cw: int, ch: int, row: int) -> None:
    """First front-facing idle cell, trimmed to its opaque pixels and enlarged 3x for the page UI."""
    cell = Image.open(idle).crop((0, row * ch, cw, (row + 1) * ch))
    cell = cell.crop(cell.getbbox())
    PORTRAITS.mkdir(parents=True, exist_ok=True)
    cell.resize((cell.width * 3, cell.height * 3), Image.NEAREST).save(PORTRAITS / f"{pid}.png", optimize=True)


def main() -> None:
    for pid in PLAYERS:
        convert_player(pid)
    (DST / "Court").mkdir(parents=True, exist_ok=True)
    for name in COURT:
        Image.open(SRC / "court" / f"{name}.webp").convert("RGBA").save(DST / "Court" / f"{name}.png", optimize=True)


if __name__ == "__main__":
    main()
