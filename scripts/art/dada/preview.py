"""把達達每個狀態的第 0 幀並排成一張預覽圖。

每一列是一個朝向（依 dada.json 的 facings），每一欄是一個狀態；格子底下標狀態名。
用法：python scripts/art/dada/preview.py
輸出：docs/characters/pixel/dada/preview.png
"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
TABLE = ROOT / "assets" / "art" / "players" / "dada.json"
ART = ROOT / "assets" / "art"
OUT = ROOT / "docs" / "characters" / "pixel" / "dada" / "preview.png"

STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
SHRINK = 2  # 352x320 的格子縮成 176x160（4 的倍數，像素仍對齊）
LABEL_H = 20
BG = (236, 233, 224, 255)
EMPTY = (200, 196, 186, 255)
TEXT = (27, 22, 38, 255)


def main() -> None:
    table = json.loads(TABLE.read_text(encoding="utf-8"))
    cw, ch = table["cellWidth"] // SHRINK, table["cellHeight"] // SHRINK
    facings = table["facings"]
    sheet = Image.new("RGBA", (cw * len(STATES), (ch + LABEL_H) * len(facings)), BG)
    draw = ImageDraw.Draw(sheet)
    for col, state in enumerate(STATES):
        entry = table["states"].get(state)
        img = Image.open(ART / entry["file"]).convert("RGBA") if entry else None
        for row, facing in enumerate(facings):
            x, y = col * cw, row * (ch + LABEL_H)
            rect = next((r for r in entry["rects"] if r["facing"] == facing and r["index"] == 0), None) if entry else None
            if rect is None:
                draw.rectangle([x + 8, y + 8, x + cw - 9, y + ch - 9], outline=EMPTY, width=2)
            else:
                cell = img.crop((rect["x"], rect["y"], rect["x"] + rect["w"], rect["y"] + rect["h"]))
                sheet.alpha_composite(cell.resize((cw, ch), Image.Resampling.NEAREST), (x, y))
            draw.text((x + 6, y + ch + 3), f"{state} · {facing}", fill=TEXT)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(OUT)
    print(f"{OUT} {sheet.size}")


if __name__ == "__main__":
    main()
