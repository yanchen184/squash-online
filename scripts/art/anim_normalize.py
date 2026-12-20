"""把球員幀表每一幀重新對齊：身體水平位置固定、腳底貼地、個別縮掉的幀放回同序列的大小。

幀表是原生 88x80 最近鄰放大 4 倍；這支程式在原生像素上處理，再放大寫回，可重跑（第二次不會再變）。

每個角色、每個朝向：
- 參考 x：該朝向 idle 各幀「不透明像素 x 中位數」的中位數
- 每幀：
  1. 縮放：sqrt(不透明像素數) 與同狀態同朝向的中位數比，超出 SCALE_LO～SCALE_HI 的幀以最近鄰縮放回中位數大小
  2. 水平：整幀平移，讓 x 中位數等於參考 x（不讓內容超出格子）
  3. 垂直：最低一列移到腳底列（celebrate 的跳躍幀只往上修，不往下壓）
- left 若原本就是 right 的鏡像，處理完 right 後重新鏡像
- GROUP_ALIGNED 列出的狀態已整組對齊（頭部 x 一致、整組身體 x 等於 idle 參考 x），這裡跳過：
  baobo 的 run、dive 由 art-src/mannequin/post.py 產出，其餘由 art-src/mannequin/stabilize.py 產出

用法：
  python scripts/art/anim_normalize.py                 # 改寫 assets/art/players/<角色>/*.webp 與 <角色>.json 的 bytes
  python scripts/art/anim_normalize.py --dry-run       # 只印每幀的修正量
  python scripts/art/anim_normalize.py --players dada jimmy
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "assets" / "art"
PIXEL_PLAYERS = ["baobo", "dada", "jimmy", "xiaobai"]
SCALE = 4
SCALE_LO = 0.86
SCALE_HI = 1.16
AIRBORNE_STATES = {"celebrate"}
STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
GROUP_ALIGNED = {(p, s) for p in PIXEL_PLAYERS for s in STATES}


@dataclass(frozen=True)
class Fix:
    state: str
    facing: str
    index: int
    dx: int
    dy: int
    scale: float


def native(cell: np.ndarray) -> np.ndarray:
    return np.ascontiguousarray(cell[SCALE // 2 :: SCALE, SCALE // 2 :: SCALE])


def upscale(cell: np.ndarray) -> np.ndarray:
    return cell.repeat(SCALE, axis=0).repeat(SCALE, axis=1)


def opaque(cell: np.ndarray) -> np.ndarray:
    return cell[..., 3] > 0


def body_x(cell: np.ndarray) -> float:
    return float(np.median(np.nonzero(opaque(cell))[1]))


def body_size(cell: np.ndarray) -> float:
    return math.sqrt(float(opaque(cell).sum()))


def rescale(cell: np.ndarray, factor: float) -> tuple[np.ndarray, float]:
    """以最近鄰縮放內容，腳底列不動、水平中心不動；放大上限是整個內容仍放得進格子，超出時往格內推，不裁切。"""
    mask = opaque(cell)
    ys, xs = np.nonzero(mask)
    top, bottom, left, right = ys.min(), ys.max(), xs.min(), xs.max()
    crop = Image.fromarray(cell[top : bottom + 1, left : right + 1])
    factor = min(factor, cell.shape[1] / crop.width, (bottom + 1) / crop.height)
    w = max(1, round(crop.width * factor))
    h = max(1, round(crop.height * factor))
    scaled = np.asarray(crop.resize((w, h), Image.NEAREST))
    out = np.zeros_like(cell)
    cx = (left + right) / 2
    x0 = min(max(0, int(round(cx - w / 2))), cell.shape[1] - w)
    y0 = bottom + 1 - h
    out[y0 : y0 + h, x0 : x0 + w] = scaled
    return out, factor


def shift(cell: np.ndarray, dx: int, dy: int) -> np.ndarray:
    out = np.zeros_like(cell)
    h, w = cell.shape[:2]
    out[max(0, dy) : h + min(0, dy), max(0, dx) : w + min(0, dx)] = cell[max(0, -dy) : h - max(0, dy), max(0, -dx) : w - max(0, dx)]
    return out


def clamp_dx(cell: np.ndarray, dx: int) -> int:
    xs = np.nonzero(opaque(cell))[1]
    return int(max(-xs.min(), min(cell.shape[1] - 1 - xs.max(), dx)))


def clamp_dy(cell: np.ndarray, dy: int) -> int:
    ys = np.nonzero(opaque(cell))[0]
    return int(max(-ys.min(), min(cell.shape[0] - 1 - ys.max(), dy)))


def normalize_sequence(cells: list[np.ndarray], state: str, ref_x: float, ground: int) -> tuple[list[np.ndarray], list[tuple[int, int, float]]]:
    sizes = [body_size(c) for c in cells]
    median_size = float(np.median(sizes))
    out, fixes = [], []
    for cell, size in zip(cells, sizes):
        ratio = size / median_size
        factor = 1.0
        if ratio < SCALE_LO or ratio > SCALE_HI:
            factor = median_size / size
            cell, factor = rescale(cell, factor)
        dx = clamp_dx(cell, int(round(ref_x - body_x(cell))))
        bottom = int(np.nonzero(opaque(cell))[0].max())
        dy = ground - bottom
        if state in AIRBORNE_STATES and dy < 0:
            dy = 0
        dy = clamp_dy(cell, dy)
        out.append(shift(cell, dx, dy))
        fixes.append((dx, dy, round(factor, 3)))
    return out, fixes


def load_cells(sheet: np.ndarray, rects: list[dict]) -> list[np.ndarray]:
    return [native(sheet[r["y"] : r["y"] + r["h"], r["x"] : r["x"] + r["w"]]) for r in rects]


def rects_of(entry: dict, facing: str) -> list[dict]:
    return sorted((r for r in entry["rects"] if r["facing"] == facing), key=lambda r: r["index"])


def is_mirror(a: list[np.ndarray], b: list[np.ndarray]) -> bool:
    return len(a) == len(b) and all(np.array_equal(x, y[:, ::-1]) for x, y in zip(a, b))


def normalize_player(pid: str, dry_run: bool) -> list[Fix]:
    table_path = ART / "players" / f"{pid}.json"
    table = json.loads(table_path.read_text(encoding="utf-8"))
    ground = math.floor(table["anchor"]["y"] / SCALE)
    facings: list[str] = table["facings"]
    sheets = {s: np.array(Image.open(ART / e["file"]).convert("RGBA")) for s, e in table["states"].items()}
    idle = table["states"]["idle"]
    ref_x = {f: round(float(np.median([body_x(c) for c in load_cells(sheets["idle"], rects_of(idle, f))]))) for f in facings}
    fixes: list[Fix] = []
    for state, entry in table["states"].items():
        if (pid, state) in GROUP_ALIGNED:
            continue
        sheet = sheets[state]
        cells = {f: load_cells(sheet, rects_of(entry, f)) for f in facings}
        mirrored = "left" in cells and "right" in cells and is_mirror(cells["left"], cells["right"])
        done: dict[str, list[np.ndarray]] = {}
        for facing in facings:
            if facing == "left" and mirrored:
                continue
            done[facing], seq_fixes = normalize_sequence(cells[facing], state, ref_x[facing], ground)
            fixes += [Fix(state, facing, i, *fx) for i, fx in enumerate(seq_fixes)]
        if mirrored:
            done["left"] = [c[:, ::-1] for c in done["right"]]
        for facing in facings:
            for rect, cell in zip(rects_of(entry, facing), done[facing]):
                sheet[rect["y"] : rect["y"] + rect["h"], rect["x"] : rect["x"] + rect["w"]] = upscale(cell)
        if dry_run:
            continue
        out = ART / entry["file"]
        Image.fromarray(sheet).save(out, "WEBP", lossless=True, quality=100, method=6, exact=True)
        entry["bytes"] = out.stat().st_size
    if not dry_run:
        table_path.write_text(json.dumps(table, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return fixes


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--players", nargs="*", default=PIXEL_PLAYERS)
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    for pid in args.players:
        fixes = normalize_player(pid, args.dry_run)
        moved = [f for f in fixes if f.dx or f.dy or f.scale != 1.0]
        worst = sorted(moved, key=lambda f: abs(f.dx) + abs(f.dy) + abs(1 - f.scale) * 40, reverse=True)[:8]
        print(f"{pid}: {len(moved)}/{len(fixes)} 幀有修正；最大：" + ", ".join(f"{f.state}/{f.facing}/{f.index} dx={f.dx} dy={f.dy} s={f.scale}" for f in worst))
    return 0


if __name__ == "__main__":
    sys.exit(main())
