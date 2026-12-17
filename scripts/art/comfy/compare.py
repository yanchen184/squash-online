"""並排比較 Codex 與 ComfyUI 產的幀：每列一個來源、同一方向的 8 幀。

用法：python scripts/art/comfy/compare.py --state run --facing front
來源：
  ComfyUI  $COMFY_PILOT/out/players/xiaobai/<state>.webp（pixelize.py 輸出）
  Codex    $XIAOBAI_RAW/<state>-<facing>.png（小白原圖，有才放；用 xiaobai/process.py 同一套量化）
  參考     assets/art/players/<id>/<state>.webp 已合併的其他角色 Codex 幀（--ref jimmy,kai）
輸出：$COMFY_PILOT/compare-<state>-<facing>.png
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts" / "art" / "comfy"))
import pixelize as pz  # noqa: E402

px = pz.px
LABEL_W, BG = 150, (232, 234, 240, 255)


def sheet_row(path: Path, facing: str) -> list[Image.Image]:
    sheet = Image.open(path).convert("RGBA")
    r = pz.FACINGS.index(facing)
    return [sheet.crop((c * px.CELL_W, r * px.CELL_H, (c + 1) * px.CELL_W, (r + 1) * px.CELL_H))
            for c in range(sheet.width // px.CELL_W)]


def codex_row(state: str, facing: str) -> list[Image.Image] | None:
    src = px.RAW / f"{state}-{facing}.png"
    if not src.exists():
        return None
    pal = pz.load_palette("xiaobai")
    frames = px.split_frames(np.asarray(Image.open(src).convert("RGB")))
    ref = [fr[1].shape[0] for fr in (frames[0], frames[-1]) if fr is not None]
    s = (px.STAND_H - 2) / float(np.mean(ref))
    return [px.render(px.frame_cell(fr[0], fr[1], s, pal), pal) for fr in frames if fr is not None]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", required=True)
    ap.add_argument("--facing", default="front", choices=pz.FACINGS)
    ap.add_argument("--ref", default="jimmy", help="逗號分隔的已合併角色，作為 Codex 畫風參考")
    args = ap.parse_args()
    rows: list[tuple[str, list[Image.Image]]] = []
    comfy = pz.PILOT / "out" / "players" / "xiaobai" / f"{args.state}.webp"
    if comfy.exists():
        rows.append(("ComfyUI 小白", sheet_row(comfy, args.facing)))
    codex = codex_row(args.state, args.facing)
    if codex:
        rows.append(("Codex 小白", codex))
    for pid in filter(None, args.ref.split(",")):
        merged = ROOT / "assets" / "art" / "players" / pid / f"{args.state}.webp"
        if merged.exists():
            rows.append((f"Codex {pid}", sheet_row(merged, args.facing)))
    if not rows:
        print("no sources")
        return 1
    cw, ch = px.CELL_W // 2, px.CELL_H // 2
    img = Image.new("RGBA", (LABEL_W + cw * pz.FRAMES, ch * len(rows)), BG)
    d = ImageDraw.Draw(img)
    font = None
    for name in ("msjh.ttc", "msyh.ttc"):
        try:
            from PIL import ImageFont
            font = ImageFont.truetype(name, 18)
            break
        except OSError:
            continue
    for r, (label, cells) in enumerate(rows):
        d.text((8, r * ch + ch // 2 - 10), label, fill=(27, 22, 38, 255), font=font)
        for c, cell in enumerate(cells[: pz.FRAMES]):
            img.alpha_composite(cell.resize((cw, ch), Image.NEAREST), (LABEL_W + c * cw, r * ch))
    out = pz.PILOT / f"compare-{args.state}-{args.facing}.png"
    img.save(out)
    print(out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
