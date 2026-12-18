"""依 assets/art/players/<id>.json 重畫 docs/characters/pixel/<id>/preview.png：每欄一個狀態、每列一個朝向，放第 0 幀。

用法：python scripts/art/comfy/preview.py --id baobo
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
BG = (236, 238, 244, 255)
LABEL_H = 40


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--id", required=True)
    args = ap.parse_args()
    table = json.loads((ROOT / "assets" / "art" / "players" / f"{args.id}.json").read_text(encoding="utf-8"))
    cw, ch, facings = table["cellWidth"], table["cellHeight"], table["facings"]
    states = [s for s in STATES if table["states"].get(s, {}).get("rects")]
    prev = Image.new("RGBA", (cw * len(states), LABEL_H + ch * len(facings)), BG)
    draw = ImageDraw.Draw(prev)
    for col, state in enumerate(states):
        entry = table["states"][state]
        sheet = Image.open(ROOT / "assets" / "art" / entry["file"]).convert("RGBA")
        draw.text((col * cw + 8, 8), state, fill=(40, 40, 48, 255), font_size=24)
        for r in entry["rects"]:
            if r["index"] == 0:
                cell = sheet.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"]))
                prev.alpha_composite(cell, (col * cw, LABEL_H + facings.index(r["facing"]) * ch))
    out = ROOT / "docs" / "characters" / "pixel" / args.id / "preview.png"
    prev.save(out)
    print(out, prev.size)
    return 0


if __name__ == "__main__":
    sys.exit(main())
