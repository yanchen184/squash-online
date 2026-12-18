"""輸出幀表修正前後對照：每角色每狀態一張 GIF（左＝前、右＝後，各朝向一列，紅線＝錨點），
外加一張全部幀疊在一起的 onion 圖（越晃越糊）。

用法：
  python scripts/art/anim_preview.py --before <舊 assets/art 目錄> --out <輸出資料夾>
  python scripts/art/anim_preview.py --before <dir> --out <dir> --players dada --states run swing_fore
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "assets" / "art"
PIXEL_PLAYERS = ["baobo", "dada", "jimmy", "xiaobai"]
SCALE = 4
ZOOM = 2
BG = (206, 208, 218, 255)


def cells(base: Path, pid: str, state: str) -> tuple[dict, dict[str, list[Image.Image]]]:
    table = json.loads((base / "players" / f"{pid}.json").read_text(encoding="utf-8"))
    entry = table["states"][state]
    sheet = Image.open(base / entry["file"]).convert("RGBA")
    out: dict[str, list[Image.Image]] = {}
    for facing in table["facings"]:
        rects = sorted((r for r in entry["rects"] if r["facing"] == facing), key=lambda r: r["index"])
        out[facing] = [sheet.crop((r["x"], r["y"], r["x"] + r["w"], r["y"] + r["h"])).resize((r["w"] // SCALE, r["h"] // SCALE), Image.NEAREST) for r in rects]
    return table, out


def guides(img: Image.Image, cols: int, rows: int, w: int, h: int, ax: int, ay: int) -> None:
    d = ImageDraw.Draw(img)
    for c in range(cols):
        for r in range(rows):
            x0, y0 = c * w, r * h
            d.line([(x0 + ax, y0), (x0 + ax, y0 + h - 1)], fill=(230, 60, 60, 255))
            d.line([(x0, y0 + ay), (x0 + w - 1, y0 + ay)], fill=(60, 90, 230, 255))


def gif_frames(before: dict[str, list[Image.Image]], after: dict[str, list[Image.Image]], ax: int, ay: int) -> list[Image.Image]:
    facings = list(after)
    w, h = after[facings[0]][0].size
    n = len(after[facings[0]])
    frames = []
    for i in range(n):
        img = Image.new("RGBA", (w * 2, h * len(facings)), BG)
        guides(img, 2, len(facings), w, h, ax, ay)
        for r, f in enumerate(facings):
            img.alpha_composite(before[f][i], (0, r * h))
            img.alpha_composite(after[f][i], (w, r * h))
        frames.append(img.resize((img.width * ZOOM, img.height * ZOOM), Image.NEAREST).convert("RGB"))
    return frames


def onion(before: dict[str, list[Image.Image]], after: dict[str, list[Image.Image]]) -> Image.Image:
    facings = list(after)
    w, h = after[facings[0]][0].size
    img = Image.new("RGBA", (w * 2, h * len(facings)), (255, 255, 255, 255))
    for r, f in enumerate(facings):
        for col, seq in enumerate((before[f], after[f])):
            acc = np.zeros((h, w), dtype=np.float32)
            for c in seq:
                acc += np.asarray(c)[..., 3] > 0
            shade = (255 - acc / len(seq) * 255).astype(np.uint8)
            tile = Image.fromarray(np.stack([shade, shade, shade, np.full_like(shade, 255)], axis=-1))
            img.paste(tile, (col * w, r * h))
    return img.resize((img.width * ZOOM, img.height * ZOOM), Image.NEAREST)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--before", type=Path, required=True)
    ap.add_argument("--after", type=Path, default=ART)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--players", nargs="*", default=PIXEL_PLAYERS)
    ap.add_argument("--states", nargs="*")
    args = ap.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    for pid in args.players:
        table, _ = cells(args.after, pid, "idle")
        ax, ay = table["anchor"]["x"] // SCALE, table["anchor"]["y"] // SCALE
        for state in args.states or list(table["states"]):
            _, before = cells(args.before, pid, state)
            _, after = cells(args.after, pid, state)
            fps = table["states"][state]["fps"]
            frames = gif_frames(before, after, ax, ay)
            frames[0].save(args.out / f"{pid}-{state}.gif", save_all=True, append_images=frames[1:], duration=round(1000 / fps), loop=0)
            onion(before, after).save(args.out / f"{pid}-{state}-onion.png")
    return 0


if __name__ == "__main__":
    sys.exit(main())
