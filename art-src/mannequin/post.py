"""ComfyUI 產出 → 包柏像素幀：縮回 88×80、量化到包柏既有調色盤、用人偶剪影裁切、補外框、組 sprite sheet。

用法：python post.py <work_dir> <anim> [--write]
  不加 --write：只輸出 <work_dir>/frames/ 與預覽拼圖
  加 --write：同時覆寫 assets/art/players/baobo/<anim>.webp 與 baobo.json 的該狀態
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

from poses import ANIMATIONS
from measure import head_x
from render import BG, CELL_H, CELL_W, OUTLINE, SCALE, draw_mannequin
from rig import FACINGS

ROOT = Path(__file__).resolve().parents[2]
PLAYER_DIR = ROOT / "assets" / "art" / "players"
UPSCALE = 4
FPS = {"run": 14, "dive": 11}
LOOP = {"run": True, "dive": False}
PALETTE_SOURCES = ["idle", "shuffle", "lunge", "swing_fore", "swing_back", "serve"]


def palette() -> np.ndarray:
    """包柏既有 sheet 中出現 ≥ 40 次的顏色（每個成品像素是 4×4 區塊）。"""
    counts: dict[tuple, int] = {}
    for s in PALETTE_SOURCES:
        a = np.array(Image.open(PLAYER_DIR / "baobo" / f"{s}.webp").convert("RGBA"))[::UPSCALE, ::UPSCALE]
        px = a[a[..., 3] > 0][:, :3]
        u, c = np.unique(px, axis=0, return_counts=True)
        for col, n in zip(map(tuple, u), c):
            counts[col] = counts.get(col, 0) + int(n)
    return np.array([c for c, n in counts.items() if n >= 40], dtype=np.float32)


def _foreground(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(np.int32) for i in range(3))
    return ~((g - np.maximum(r, b) > 45) & (g > 110))


def _blocks(mask: np.ndarray) -> np.ndarray:
    h, w = mask.shape
    return mask.reshape(h // SCALE, SCALE, w // SCALE, SCALE).mean(axis=(1, 3))


def quantize(rgb: np.ndarray, pal: np.ndarray) -> np.ndarray:
    flat = rgb.reshape(-1, 3).astype(np.float32)
    w = np.array([0.30, 0.59, 0.11], dtype=np.float32) * 3
    d = (((flat[:, None, :] - pal[None, :, :]) ** 2) * w).sum(-1)
    return pal[d.argmin(1)].reshape(rgb.shape).astype(np.uint8)


ACCENT_MIN_SAT = 150
SHOE_ROWS = 7


def _drop_accent_off_shoes(rgb: np.ndarray, core: np.ndarray, alpha: np.ndarray, pal: np.ndarray) -> np.ndarray:
    """螢光黃綠只留在球拍與鞋子；身體其他位置改用最近的非螢光色。"""
    sat = pal.max(1) - pal.min(1)
    accent = sat >= ACCENT_MIN_SAT
    is_accent = (np.abs(rgb[..., None, :].astype(np.int16) - pal[accent].astype(np.int16)).sum(-1) == 0).any(-1)
    rows = np.where(alpha.any(1))[0]
    body = np.zeros_like(alpha)
    if rows.size:
        body[: rows.max() - SHOE_ROWS + 1] = True
    fix = is_accent & alpha & body
    out = rgb.copy()
    out[fix] = quantize(core[fix][None], pal[~accent])[0]
    return out


def to_frame(gen: Image.Image, mannequin: Image.Image, bare: Image.Image, pal: np.ndarray) -> Image.Image:
    """bare = 不畫球拍的人偶；兩者不同的像素就是看得到的球拍，最後直接蓋回人偶的球拍色。"""
    g = np.array(gen.convert("RGB"))
    m = np.array(mannequin.convert("RGB"))
    man_mask = _blocks(_foreground(m)) >= 0.5
    gen_mask = _blocks(_foreground(g)) >= 0.5
    alpha = gen_mask & ndimage.binary_dilation(man_mask, iterations=1)
    alpha = ndimage.binary_fill_holes(alpha) & (gen_mask | man_mask)
    # 每塊取中央 4×4 的平均色，避開 SD 在格線邊緣的模糊
    h, w = alpha.shape
    core = g.reshape(h, SCALE, w, SCALE, 3)[:, 1:SCALE - 1, :, 1:SCALE - 1].mean(axis=(1, 3))
    rgb = quantize(core, pal)
    edge = alpha & ~ndimage.binary_erosion(alpha, structure=np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]]))
    rgb[edge] = OUTLINE
    rgb = _drop_accent_off_shoes(rgb, core, alpha, pal)
    b = np.array(bare.convert("RGB"))
    racket = _blocks(np.abs(m.astype(np.int16) - b).sum(-1) > 0) >= 0.5
    man_core = m.reshape(h, SCALE, w, SCALE, 3)[:, SCALE // 2, :, SCALE // 2]
    rgb[racket] = quantize(man_core[racket][None], pal)[0]
    alpha = alpha | racket
    rgba = np.dstack([rgb, np.where(alpha, 255, 0).astype(np.uint8)])
    rgba[~alpha] = 0
    return Image.fromarray(rgba, "RGBA")


FOOT_ROW = 77


def _shift(a: np.ndarray, dx: int, dy: int) -> np.ndarray:
    out = np.zeros_like(a)
    h, w = a.shape[:2]
    ys, yd = (slice(0, h - dy), slice(dy, h)) if dy >= 0 else (slice(-dy, h), slice(0, h + dy))
    xs, xd = (slice(0, w - dx), slice(dx, w)) if dx >= 0 else (slice(-dx, w), slice(0, w + dx))
    out[yd, xd] = a[ys, xs]
    return out


def idle_body_x(facing: str) -> int:
    """idle 該朝向各幀不透明像素 x 中位數的中位數（同 scripts/art/anim_normalize.py 的參考 x）；left 取 right 的鏡像。"""
    table = json.loads((PLAYER_DIR / "baobo.json").read_text(encoding="utf-8"))
    idle = table["states"]["idle"]
    sheet = np.array(Image.open(PLAYER_DIR.parent / idle["file"]).convert("RGBA"))
    src = "right" if facing == "left" else facing
    xs = [float(np.median(np.nonzero(sheet[r["y"]:r["y"] + r["h"]:UPSCALE, r["x"]:r["x"] + r["w"]:UPSCALE, 3] > 0)[1]))
          for r in idle["rects"] if r["facing"] == src]
    ref = round(float(np.median(xs)))
    return CELL_W - 1 - ref if facing == "left" else ref


def _body_x(a: np.ndarray) -> float:
    return float(np.median(np.nonzero(a[..., 3] > 0)[1]))


def align_group(frames: list[Image.Image], ref_x: int) -> list[Image.Image]:
    """同一朝向的幀：腳底最低列貼齊 FOOT_ROW，頭部 x 對齊整組中位數（量法同 measure.head_x），
    再整組平移讓身體 x 中位數的中位數等於 idle 的參考 x（平移量受限於不裁切任何幀）。"""
    arrs = [np.array(f) for f in frames]
    heads = [head_x(a) for a in arrs]
    target = float(np.median([h[0] for h in heads if h]))
    placed = []
    for a, h in zip(arrs, heads):
        bottom = int(np.nonzero((a[..., 3] > 0).any(1))[0].max())
        dx = round(target - h[0]) if h else 0
        placed.append(_shift(a, dx, FOOT_ROW - bottom))
    group_dx = round(ref_x - float(np.median([_body_x(a) for a in placed])))
    cols = [np.nonzero((a[..., 3] > 0).any(0))[0] for a in placed]
    group_dx = max(max(-c.min() for c in cols), min(min(CELL_W - 1 - c.max() for c in cols), group_dx))
    return [Image.fromarray(_shift(a, int(group_dx), 0), "RGBA") for a in placed]


def build(work: Path, anim: str, write: bool) -> None:
    n, fn = ANIMATIONS[anim]
    pal = palette()
    out = work / "frames"
    out.mkdir(parents=True, exist_ok=True)
    cw, ch = CELL_W * UPSCALE, CELL_H * UPSCALE
    sheet = Image.new("RGBA", (cw * n, ch * len(FACINGS)), (0, 0, 0, 0))
    rects = []
    for row, facing in enumerate(FACINGS):
        frames: list[Image.Image] = []
        for i in range(n):
            stem = f"{anim}-{facing}-{i}"
            fixed = work / "fixed" / f"{stem}.png"
            if fixed.exists():
                frame = Image.open(fixed).convert("RGBA")
            else:
                frame = to_frame(Image.open(work / "gen" / f"{stem}.png"), draw_mannequin(fn(i), facing, BG),
                                 draw_mannequin(fn(i), facing, BG, with_racket=False), pal)
            frames.append(frame)
        for i, frame in enumerate(align_group(frames, idle_body_x(facing))):
            frame.save(out / f"{anim}-{facing}-{i}.png")
            sheet.paste(frame.resize((cw, ch), Image.NEAREST), (i * cw, row * ch))
            rects.append({"facing": facing, "index": i, "x": i * cw, "y": row * ch, "w": cw, "h": ch})
    bg = Image.new("RGBA", sheet.size, (120, 140, 120, 255))
    bg.alpha_composite(sheet)
    bg.convert("RGB").resize((sheet.width // 2, sheet.height // 2), Image.NEAREST).save(work / f"sheet-{anim}.png")
    if not write:
        return
    dest = PLAYER_DIR / "baobo" / f"{anim}.webp"
    sheet.save(dest, "WEBP", lossless=True, quality=100, method=6)
    table_path = PLAYER_DIR / "baobo.json"
    table = json.loads(table_path.read_text(encoding="utf-8"))
    table["states"][anim] = {
        "file": f"players/baobo/{anim}.webp", "frames": n, "fps": FPS[anim], "loop": LOOP[anim],
        "width": sheet.width, "height": sheet.height, "bytes": dest.stat().st_size, "rects": rects,
    }
    table_path.write_text(json.dumps(table, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("work", type=Path)
    ap.add_argument("anim", choices=sorted(ANIMATIONS))
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    build(a.work, a.anim, a.write)
