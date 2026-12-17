"""Checks baobo's sprite sheets against docs/animation-states.md and the pixel-art rules.

Checks: json cell/anchor/frames, sheet size and bytes match the json, feet bottom row within
anchor +-4 px in every cell, <= 24 colours, every 4x4 block uniform, alpha only 0 or 255.
Usage: python scripts/art/baobo/check.py   (exit code 1 on any failure)
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
TABLE = ROOT / "assets" / "art" / "players" / "baobo.json"
ART = ROOT / "assets" / "art"
STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
FACINGS = ["back", "front", "left", "right"]
MAX_COLORS, SCALE, TOL = 24, 4, 4


def main() -> int:
    t = json.loads(TABLE.read_text(encoding="utf-8"))
    fails: list[str] = []

    def need(ok: bool, msg: str) -> None:
        if not ok:
            fails.append(msg)

    need(t["cellWidth"] == 352 and t["cellHeight"] == 320, "cell size is not 352x320")
    need(t["anchor"] == {"x": 176, "y": 310}, f"anchor {t['anchor']} != (176, 310)")
    ay = t["anchor"]["y"]
    colours: set[tuple[int, ...]] = set()
    cells = 0
    for state in STATES:
        sheet = t["states"].get(state)
        need(sheet is not None, f"{state}: not listed in baobo.json")
        if not sheet or not sheet["rects"]:
            print(f"  {state:<11} missing (fallback)")
            continue
        path = ART / sheet["file"]
        im = Image.open(path)
        need(im.size == (sheet["width"], sheet["height"]), f"{state}: size {im.size} != json")
        need(path.stat().st_size == sheet["bytes"], f"{state}: bytes != json")
        need(sheet["frames"] == 8, f"{state}: frames != 8")
        a = np.asarray(im.convert("RGBA"))
        alpha = a[..., 3]
        need(bool(np.isin(alpha, (0, 255)).all()), f"{state}: semi-transparent pixels")
        blocks = a.reshape(a.shape[0] // SCALE, SCALE, a.shape[1] // SCALE, SCALE, 4)
        need(bool((blocks == blocks[:, :1, :, :1]).all()), f"{state}: not aligned to 4x4 blocks")
        colours |= {tuple(c) for c in a[alpha > 0][:, :3].tolist()}
        facings = []
        for f in FACINGS:
            rects = [r for r in sheet["rects"] if r["facing"] == f]
            if not rects:
                continue
            facings.append(f)
            need(len(rects) == 8, f"{state}/{f}: {len(rects)} rects")
            for r in rects:
                cell = alpha[r["y"]:r["y"] + r["h"], r["x"]:r["x"] + r["w"]]
                ys = np.nonzero(cell.any(axis=1))[0]
                cells += 1
                if ys.size == 0:
                    fails.append(f"{state}/{f}/{r['index']}: empty")
                    continue
                need(abs(int(ys.max()) - ay) <= TOL, f"{state}/{f}/{r['index']}: feet row {ys.max()} not within {ay}+-{TOL}")
        print(f"  {state:<11} {'/'.join(facings):<16} {im.size[0]}x{im.size[1]}")
    need(len(colours) <= MAX_COLORS, f"{len(colours)} colours > {MAX_COLORS}")
    print(f"cells {cells}, colours {len(colours)} (<= {MAX_COLORS}), anchor ({t['anchor']['x']},{ay})")
    for f in fails:
        print("FAIL", f)
    print("PASS" if not fails else f"{len(fails)} failures")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
