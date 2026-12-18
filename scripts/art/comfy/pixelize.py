"""把 gen_motion.py 生成的 Wan 影格轉成遊戲幀表（8 幀 × 該角色幀表的朝向）。

流程：去背（背景色見 profiles.py）→ 留最大連通塊 → 以 1/UP 眾數縮回原生像素並套用角色既有色盤
（該角色已合併 sheet 用到的顏色）→ 補 1 px 描邊 #1B1626 → 雙腳對齊錨點放進 88x80
→ 最近鄰放大 4 倍成 352x320。整段太高或太寬時統一微縮（最多到 MIN_FIT）；腳中心對齊後仍碰到
格子上、左、右緣的幀，從原始影格以較小比例重新縮圖（每次 ×SHRINK_STEP，最小 SHRINK_MIN），不裁切。
選幀：循環動作找首尾最像的一段再等距取 8 幀；其餘依累積動作量等距取 8 幀。
幀表有 left 時由 right 鏡像。

用法：
  python scripts/art/comfy/pixelize.py --id baobo --state celebrate --seed back=11 --seed front=12 --seed right=11
  python scripts/art/comfy/pixelize.py --id baobo --state celebrate ... --pick right=3,6,9,12,15,18,21,24
  python scripts/art/comfy/pixelize.py ... --install   # 寫進 assets/art/players/<id>/ 與 <id>.json
輸入：$COMFY_PILOT/raw/<id>-<state>-<facing>-s<seed>/frame_*.png
輸出：$COMFY_PILOT/out/players/<id>/<state>.webp（未 --install 時）、$COMFY_PILOT/out/<id>-<state>-pick.png（選幀總覽）
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(ROOT / "scripts" / "art" / "xiaobai"))
import process as px  # noqa: E402  共用縮圖、描邊、render
from profiles import CHARACTERS, FPS, LOOP, key_mask  # noqa: E402

PILOT = Path(os.environ.get("COMFY_PILOT", Path(os.environ.get("TEMP", "/tmp")) / "solosquash" / "comfy-pilot"))
ART = ROOT / "assets" / "art"
UP = 6
FRAMES = 8
MIRROR = {"left": "right"}
MIN_FIT = 0.85
SHRINK_STEP = 0.96
SHRINK_MIN = 0.6


def load_table(pid: str, base: Path = ART) -> dict:
    path = base / "players" / f"{pid}.json"
    if not path.exists():
        path = ART / "players" / f"{pid}.json"
    return json.loads(path.read_text(encoding="utf-8"))


def load_palette(pid: str, skip: str) -> np.ndarray:
    """該角色已合併 sheet 的所有顏色，描邊色放第 0 個（add_outline 用索引 0 當描邊）。"""
    table = load_table(pid)
    colours: set[tuple[int, int, int]] = set()
    for state, entry in table["states"].items():
        if state == skip or not entry["rects"]:
            continue
        a = np.asarray(Image.open(ART / entry["file"]).convert("RGBA"))
        colours |= {tuple(c) for c in a[a[..., 3] > 0][:, :3].tolist()}
    colours.discard(px.OUTLINE)
    return np.array([px.OUTLINE, *sorted(colours)], dtype=np.int32)


def solid_mask(path: Path, bg: str) -> tuple[np.ndarray, np.ndarray]:
    rgb = np.asarray(Image.open(path).convert("RGB"))
    solid = ndimage.binary_opening(key_mask(rgb, bg), structure=np.ones((3, 3)))
    labels, count = ndimage.label(solid, structure=np.ones((3, 3)))
    if count == 0:
        return rgb, solid
    sizes = ndimage.sum(solid, labels, np.arange(1, count + 1))
    return rgb, np.isin(labels, np.nonzero(sizes >= sizes.max() * 0.05)[0] + 1)


def extent(mask: np.ndarray) -> tuple[int, int]:
    ys, xs = np.nonzero(mask)
    return (int(ys.max() - ys.min() + 1), int(xs.max() - xs.min() + 1)) if len(ys) else (0, 0)


def native_cell(rgb: np.ndarray, keep: np.ndarray, pal: np.ndarray, scale: float) -> np.ndarray | None:
    if not keep.any():
        return None
    ys, xs = np.nonzero(keep)
    crop = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    factor = 1.0
    while True:
        ix = px.add_outline(px.downsample(rgb[crop], keep[crop], scale * factor, pal))
        cell = place_clip(ix)
        if not clipped(cell) or factor * SHRINK_STEP < SHRINK_MIN:
            return cell
        factor *= SHRINK_STEP


def place_clip(ix: np.ndarray) -> np.ndarray:
    """雙腳最底列放在 FOOT_ROW、腳中心放在格子中線；超出 88x80 的部分裁掉（native_cell 會先縮小避免）。"""
    rows = np.nonzero((ix >= 0).any(1))[0]
    cols = np.nonzero((ix >= 0).any(0))[0]
    ix = ix[rows.min(): rows.max() + 1, cols.min(): cols.max() + 1]
    h, w = ix.shape
    top = px.FOOT_ROW + 1 - h
    left = int(round(px.NATIVE_W / 2 - 0.5 - px.feet_center(ix)))
    cell = np.full((px.NATIVE_H + 2 * h, px.NATIVE_W + 2 * w), -1, dtype=np.int32)
    cell[top + h: top + 2 * h, left + w: left + 2 * w] = ix
    return cell[h: h + px.NATIVE_H, w: w + px.NATIVE_W]


def clipped(cell: np.ndarray) -> bool:
    """實心像素碰到格子上、左、右邊緣 = 有東西被裁掉。"""
    solid = cell >= 0
    return bool(solid[0].any() or solid[:, 0].any() or solid[:, -1].any())


def pick_frames(cells: list[np.ndarray], loop: bool) -> list[int]:
    n = len(cells)
    if not loop:
        motion = np.array([0.0] + [float((cells[k] != cells[k - 1]).sum()) for k in range(1, n)])
        cum = np.cumsum(motion)
        targets = np.linspace(0, cum[-1], FRAMES)
        return [int(np.searchsorted(cum, t)) for t in targets]
    solid = [c >= 0 for c in cells]
    best = (1e9, 0, n - 1)
    for i in range(4, n):
        for j in range(i + 8, min(n, i + 24)):
            diff = float((solid[i] ^ solid[j]).sum() + (cells[i] != cells[j]).sum() * 0.25) / (j - i) ** 0.25
            if diff < best[0]:
                best = (diff, i, j)
    _, i, j = best
    return [i + round(k * (j - i) / FRAMES) for k in range(FRAMES)]


def clip_dir(pid: str, state: str, facing: str, seed: int) -> Path:
    return PILOT / "raw" / f"{pid}-{state}-{facing}-s{seed}"


def clip_cells(pid: str, state: str, facing: str, seed: int, pal: np.ndarray) -> list[np.ndarray]:
    files = sorted(clip_dir(pid, state, facing, seed).glob("frame_*.png"))
    if not files:
        raise FileNotFoundError(clip_dir(pid, state, facing, seed))
    bg = CHARACTERS[pid]["bg"]
    masks = [solid_mask(f, bg) for f in files]
    sizes = [extent(m) for _, m in masks]
    tall = max(h for h, _ in sizes) / UP
    wide = max(w for _, w in sizes) / UP
    fit = min(1.0, (px.FOOT_ROW - 1) / tall, (px.NATIVE_W - 2) / wide)
    scale = max(fit, MIN_FIT) / UP
    cells = [native_cell(rgb, m, pal, scale) for rgb, m in masks]
    return [c if c is not None else np.full((px.NATIVE_H, px.NATIVE_W), -1, dtype=np.int32) for c in cells]


def build(pid: str, state: str, seeds: dict[str, int], picks_override: dict[str, list[int]]):
    pal = load_palette(pid, state)
    facings = load_table(pid)["facings"]
    sheet = Image.new("RGBA", (px.CELL_W * FRAMES, px.CELL_H * len(facings)), (0, 0, 0, 0))
    picks: dict[str, list[int]] = {}
    rows: dict[str, list[Image.Image]] = {}
    for facing in facings:
        src = MIRROR.get(facing, facing) if MIRROR.get(facing) in facings else facing
        if src not in rows:
            cells = clip_cells(pid, state, src, seeds[src], pal)
            picks[src] = picks_override.get(src) or pick_frames(cells, state in LOOP)
            rows[src] = [px.render(cells[i], pal) for i in picks[src]]
            cut = [k for k, i in enumerate(picks[src]) if clipped(cells[i])]
            if cut:
                print(f"{state}-{src}: frames clipped at cell edge {cut}")
        imgs = rows[src] if src == facing else [ImageOps.mirror(im) for im in rows[src]]
        r = facings.index(facing)
        for c, im in enumerate(imgs):
            sheet.alpha_composite(im, (c * px.CELL_W, r * px.CELL_H))
    overview = Image.new("RGBA", sheet.size, (232, 234, 240, 255))
    overview.alpha_composite(sheet)
    return sheet, overview.resize((sheet.width // 2, sheet.height // 2), Image.NEAREST), picks, facings


def table_entry(pid: str, state: str, file: Path, facings: list[str]) -> dict:
    rects = [{"facing": f, "index": c, "x": c * px.CELL_W, "y": r * px.CELL_H, "w": px.CELL_W, "h": px.CELL_H}
             for r, f in enumerate(facings) for c in range(FRAMES)]
    return {"file": f"players/{pid}/{state}.webp", "frames": FRAMES, "fps": FPS[state], "loop": state in LOOP,
            "width": px.CELL_W * FRAMES, "height": px.CELL_H * len(facings), "bytes": file.stat().st_size,
            "rects": rects}


def save(pid: str, state: str, sheet: Image.Image, base: Path, facings: list[str]) -> Path:
    out = base / "players" / pid / f"{state}.webp"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, "WEBP", lossless=True, quality=100, method=6, exact=True)
    table = load_table(pid, base)
    table["states"][state] = table_entry(pid, state, out, facings)
    (base / "players" / f"{pid}.json").write_text(json.dumps(table, indent=1, ensure_ascii=False) + "\n",
                                                  encoding="utf-8")
    return out


def parse_kv(items: list[str], conv) -> dict:
    out = {}
    for item in items:
        k, v = item.split("=", 1)
        out[k] = conv(v)
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--id", required=True, choices=sorted(CHARACTERS))
    ap.add_argument("--state", required=True, choices=sorted(s for s in FPS if s != "idle"))
    ap.add_argument("--seed", action="append", default=[], help="facing=seed；沒給的朝向用 11")
    ap.add_argument("--pick", action="append", default=[], help="facing=i,i,...（8 個影格編號）手動選幀")
    ap.add_argument("--install", action="store_true", help="寫進 assets/art（不碰 idle 與其他角色）")
    args = ap.parse_args()
    seeds = {f: 11 for f in ("back", "front", "left", "right")} | parse_kv(args.seed, int)
    picks_override = parse_kv(args.pick, lambda v: [int(x) for x in v.split(",")])
    sheet, overview, picks, facings = build(args.id, args.state, seeds, picks_override)
    base = ART if args.install else PILOT / "out"
    out = save(args.id, args.state, sheet, base, facings)
    (PILOT / "out").mkdir(parents=True, exist_ok=True)
    overview.save(PILOT / "out" / f"{args.id}-{args.state}-pick.png")
    print(f"{out} picks={picks}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
