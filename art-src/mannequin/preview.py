"""人偶與骨架預覽拼圖：python preview.py <out_dir>"""
from __future__ import annotations
import sys
from pathlib import Path
from PIL import Image
from poses import ANIMATIONS
from render import draw_mannequin, draw_openpose, CELL_W, CELL_H, SCALE
from rig import FACINGS

out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
for name, (n, fn) in ANIMATIONS.items():
    for kind, draw in (("mannequin", draw_mannequin), ("openpose", draw_openpose)):
        sheet = Image.new("RGB", (CELL_W * SCALE * n // 3, CELL_H * SCALE * len(FACINGS) // 3))
        for r, f in enumerate(FACINGS):
            for i in range(n):
                im = draw(fn(i), f).resize((CELL_W * SCALE // 3, CELL_H * SCALE // 3), Image.NEAREST)
                sheet.paste(im, (i * im.width, r * im.height))
        sheet.save(out / f"{kind}_{name}.png")
