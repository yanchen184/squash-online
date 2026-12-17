"""把 gen_motion.py 生成的 Wan 影格轉成遊戲幀表（8 幀 × back/front/left/right）。

流程：綠幕去背 → 留最大連通塊 → 以 1/UP 眾數縮回原生像素並套用角色既有色盤（idle 的 palette.json）
→ 補 1 px 描邊 #1B1626 → 雙腳對齊錨點放進 88x80（超出格子的部分裁掉；run 整段統一微縮讓頭頂放得下）
→ 最近鄰放大 4 倍成 352x320。
選幀：run 找首尾最像的一段循環再等距取 8 幀；其餘動作依累積動作量等距取 8 幀。left 由 right 鏡像。

用法：
  python scripts/art/comfy/pixelize.py --id xiaobai --state run [--seed 11]
  python scripts/art/comfy/pixelize.py --id xiaobai --state run --install   # 寫進 assets 與 <id>.json
輸入：$COMFY_PILOT/raw/<id>-<state>-<facing>-s<seed>/frame_*.png
輸出：$COMFY_PILOT/out/players/<id>/<state>.webp、$COMFY_PILOT/out/<id>-<state>-pick.png（選幀總覽）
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

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts" / "art" / "xiaobai"))
import process as px  # noqa: E402  共用去背、縮圖、描邊、放格子

PILOT = Path(os.environ.get("COMFY_PILOT", Path(os.environ.get("TEMP", "/tmp")) / "solosquash" / "comfy-pilot"))
UP = 6
FRAMES = 8
FACINGS = ["back", "front", "left", "right"]
MIRROR = {"left": "right"}
FPS = {"run": 14, "swing_fore": 16}
LOOP = {"run"}


def load_palette(pid: str) -> np.ndarray:
    hexes = json.loads((ROOT / "docs" / "characters" / "pixel" / pid / "palette.json").read_text(encoding="utf-8"))
    return np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in hexes], dtype=np.int32)


def body_height(path: Path) -> int:
    ys = np.nonzero(px.key_mask(np.asarray(Image.open(path).convert("RGB"))).any(1))[0]
    return int(ys.max() - ys.min() + 1) if len(ys) else 0


def native_cell(path: Path, pal: np.ndarray, scale: float = 1 / UP) -> np.ndarray | None:
    rgb = np.asarray(Image.open(path).convert("RGB"))
    solid = ndimage.binary_opening(px.key_mask(rgb), structure=np.ones((3, 3)))
    labels, count = ndimage.label(solid, structure=np.ones((3, 3)))
    if count == 0:
        return None
    sizes = ndimage.sum(solid, labels, np.arange(1, count + 1))
    keep = np.isin(labels, np.nonzero(sizes >= sizes.max() * 0.05)[0] + 1)
    ys, xs = np.nonzero(keep)
    crop = (slice(ys.min(), ys.max() + 1), slice(xs.min(), xs.max() + 1))
    ix = px.add_outline(px.downsample(rgb[crop], keep[crop], scale, pal))
    return place_clip(ix)


def place_clip(ix: np.ndarray) -> np.ndarray:
    """雙腳最底列放在 FOOT_ROW、腳中心放在格子中線；超出 88x80 的部分（多半是球拍）裁掉，不縮放。"""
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
        # 依累積動作量等距取幀：靜止段少取、揮拍段多取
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


def build(pid: str, state: str, seed: int) -> tuple[Image.Image, Image.Image, dict]:
    pal = load_palette(pid)
    sheet = Image.new("RGBA", (px.CELL_W * FRAMES, px.CELL_H * len(FACINGS)), (0, 0, 0, 0))
    picks: dict[str, list[int]] = {}
    rows: dict[str, list[Image.Image]] = {}
    for facing in FACINGS:
        src = MIRROR.get(facing, facing)
        if src not in rows:
            files = sorted(clip_dir(pid, state, src, seed).glob("frame_*.png"))
            if not files:
                raise FileNotFoundError(clip_dir(pid, state, src, seed))
            scale = 1 / UP
            if state in LOOP:
                # Wan 跑步時會把角色拉高幾 %；整段統一微縮，讓頭頂（含描邊）放得進格子
                scale = min(scale, (px.FOOT_ROW - 1) / max(body_height(f) for f in files))
            cells = [c for c in (native_cell(f, pal, scale) for f in files) if c is not None]
            picks[src] = pick_frames(cells, state in LOOP)
            rows[src] = [px.render(cells[i], pal) for i in picks[src]]
            cut = [k for k, i in enumerate(picks[src]) if clipped(cells[i])]
            if cut:
                print(f"{state}-{src}: frames clipped at cell edge {cut}")
        imgs = rows[src] if src == facing else [ImageOps.mirror(im) for im in rows[src]]
        r = FACINGS.index(facing)
        for c, im in enumerate(imgs):
            sheet.alpha_composite(im, (c * px.CELL_W, r * px.CELL_H))
    overview = Image.new("RGBA", sheet.size, (232, 234, 240, 255))
    overview.alpha_composite(sheet)
    return sheet, overview.resize((sheet.width // 2, sheet.height // 2), Image.NEAREST), picks


def table_entry(pid: str, state: str, file: Path) -> dict:
    rects = [{"facing": f, "index": c, "x": c * px.CELL_W, "y": r * px.CELL_H, "w": px.CELL_W, "h": px.CELL_H}
             for r, f in enumerate(FACINGS) for c in range(FRAMES)]
    return {"file": f"players/{pid}/{state}.webp", "frames": FRAMES, "fps": FPS[state], "loop": state in LOOP,
            "width": px.CELL_W * FRAMES, "height": px.CELL_H * len(FACINGS), "bytes": file.stat().st_size,
            "rects": rects}


def save(pid: str, state: str, sheet: Image.Image, base: Path) -> Path:
    out = base / "players" / pid / f"{state}.webp"
    out.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out, "WEBP", lossless=True, quality=100, method=6, exact=True)
    table_path = base / "players" / f"{pid}.json"
    src_table = table_path if table_path.exists() else ROOT / "assets" / "art" / "players" / f"{pid}.json"
    table = json.loads(src_table.read_text(encoding="utf-8"))
    table["states"][state] = table_entry(pid, state, out)
    table_path.write_text(json.dumps(table, indent=1), encoding="utf-8")
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--id", default="xiaobai")
    ap.add_argument("--state", required=True, choices=sorted(FPS))
    ap.add_argument("--seed", type=int, default=11)
    ap.add_argument("--install", action="store_true", help="寫進 assets/art（不碰 idle 與其他角色）")
    args = ap.parse_args()
    sheet, overview, picks = build(args.id, args.state, args.seed)
    base = ROOT / "assets" / "art" if args.install else PILOT / "out"
    out = save(args.id, args.state, sheet, base)
    (PILOT / "out").mkdir(parents=True, exist_ok=True)
    overview.save(PILOT / "out" / f"{args.id}-{args.state}-pick.png")
    print(f"{out} picks={picks}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
