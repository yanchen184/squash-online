"""每格在多個 seed 的 ComfyUI 產出中，挑配色最接近人偶的一張，存成 gen/<stem>.png。

用法：python pick.py <work_dir> <anim>
候選檔：gen/<stem>_s0.png（第一次執行時由 gen/<stem>.png 改名而來）、gen/<stem>_s1.png、gen/<stem>_s2.png …
分數 = 人偶剪影內，SD 每塊中央色與人偶同位置顏色的平均 RGB 距離（越低越好）。
"""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path

import numpy as np
from PIL import Image

from poses import ANIMATIONS
from post import _foreground
from render import BG, SCALE, draw_mannequin
from rig import FACINGS


def score(gen: Image.Image, mannequin: Image.Image) -> float:
    g = np.array(gen.convert("RGB")).astype(np.float32)
    m = np.array(mannequin.convert("RGB")).astype(np.float32)
    h, w = g.shape[0] // SCALE, g.shape[1] // SCALE
    gc = g.reshape(h, SCALE, w, SCALE, 3)[:, 1:SCALE - 1, :, 1:SCALE - 1].mean(axis=(1, 3))
    mc = m.reshape(h, SCALE, w, SCALE, 3)[:, SCALE // 2, :, SCALE // 2]
    mask = _foreground(mc.astype(np.uint8))
    return float(np.sqrt(((gc - mc) ** 2).sum(-1))[mask].mean())


def pick(work: Path, anim: str) -> None:
    n, fn = ANIMATIONS[anim]
    gen = work / "gen"
    for facing in FACINGS:
        for i in range(n):
            stem = f"{anim}-{facing}-{i}"
            s0 = gen / f"{stem}_s0.png"
            if not s0.exists():
                shutil.copyfile(gen / f"{stem}.png", s0)
            man = draw_mannequin(fn(i), facing, BG)
            cands = sorted(gen.glob(f"{stem}_s[0-9].png"))
            scored = sorted((score(Image.open(c), man), c) for c in cands)
            best = scored[0][1]
            shutil.copyfile(best, gen / f"{stem}.png")
            print(stem, best.stem.split("_")[-1], " ".join(f"{s:.0f}" for s, _ in scored))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("work", type=Path)
    ap.add_argument("anim", choices=sorted(ANIMATIONS))
    a = ap.parse_args()
    pick(a.work, a.anim)


if __name__ == "__main__":
    main()
