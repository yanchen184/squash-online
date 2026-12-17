"""檢查達達的像素 sprite sheet 是否符合規格。

用法：python scripts/art/dada/check.py   （有任何一項不過，結束碼 1）
檢查：sheet 尺寸與幀表一致、每格腳底落在錨點 ±4 px、全角色色數 ≤ 24、像素對齊 4×4、
      alpha 只有 0 或 255、圖不碰格子左右上緣（沒被裁切）、10 個狀態都在。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
TABLE = ROOT / "assets" / "art" / "players" / "dada.json"
STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
CELL_W, CELL_H, FRAMES, PX = 352, 320, 8, 4
ANCHOR = (176, 310)
TOL = 4
FOOT_ROWS = 4  # 與 build.py 相同：最下面 4 列原生像素的左右範圍中點
MAX_COLORS = 24


def main() -> int:
    table = json.loads(TABLE.read_text(encoding="utf-8"))
    fails: list[str] = []
    colors: set[tuple[int, int, int]] = set()
    cells = 0
    if (table["cellWidth"], table["cellHeight"]) != (CELL_W, CELL_H):
        fails.append(f"格子 {table['cellWidth']}x{table['cellHeight']} 應為 {CELL_W}x{CELL_H}")
    if (table["anchor"]["x"], table["anchor"]["y"]) != ANCHOR:
        fails.append(f"錨點 {table['anchor']} 應為 {ANCHOR}")
    for state in STATES:
        sheet = table["states"].get(state)
        if sheet is None:
            fails.append(f"{state}: 幀表沒有這個狀態")
            continue
        img = np.asarray(Image.open(ROOT / "assets" / "art" / sheet["file"]).convert("RGBA"))
        h, w = img.shape[:2]
        facings = sorted({r["facing"] for r in sheet["rects"]})
        if (w, h) != (sheet["width"], sheet["height"]) or (w, h) != (CELL_W * FRAMES, CELL_H * len(facings)):
            fails.append(f"{state}: sheet {w}x{h} 與幀表或規格不符")
        if sheet["frames"] != FRAMES or len(sheet["rects"]) != FRAMES * len(facings):
            fails.append(f"{state}: 幀數不符")
        alpha = img[..., 3]
        if not np.isin(alpha, (0, 255)).all():
            fails.append(f"{state}: 有半透明像素 {int((~np.isin(alpha, (0, 255))).sum())} 個")
        blocks = img.reshape(h // PX, PX, w // PX, PX, 4)
        if not (blocks == blocks[:, :1, :, :1, :]).all():
            fails.append(f"{state}: 有像素沒對齊 {PX}x{PX} 格")
        colors |= {tuple(c) for c in img[..., :3][alpha == 255].reshape(-1, 3)}
        for r in sheet["rects"]:
            cell = alpha[r["y"]: r["y"] + r["h"], r["x"]: r["x"] + r["w"]] > 0
            cells += 1
            if not cell.any():
                fails.append(f"{state}-{r['facing']}-{r['index']}: 空格")
                continue
            if cell[:, :PX].any() or cell[:, -PX:].any() or cell[:PX].any():
                fails.append(f"{state}-{r['facing']}-{r['index']}: 圖碰到格子邊緣，可能被裁切")
            rows = np.nonzero(cell.any(axis=1))[0]
            bottom = rows.max()
            # 腳底那一列是 4 px 高的原生像素，錨點 y 落在這一列裡
            if not (ANCHOR[1] - TOL <= bottom <= ANCHOR[1] + TOL):
                fails.append(f"{state}-{r['facing']}-{r['index']}: 腳底 y={bottom}，錨點 {ANCHOR[1]}±{TOL}")
            xs = np.nonzero(cell[bottom - FOOT_ROWS * PX + 1: bottom + 1].any(axis=0))[0]
            med = (xs.min() + xs.max() + 1) / 2
            if abs(med - ANCHOR[0]) > TOL + PX:
                fails.append(f"{state}-{r['facing']}-{r['index']}: 腳底中心 x={med:.0f}，錨點 {ANCHOR[0]}")
    print(f"狀態 {len(table['states'])}/10，格數 {cells}，全角色色數 {len(colors)}（上限 {MAX_COLORS}）")
    if len(colors) > MAX_COLORS:
        fails.append(f"色數 {len(colors)} 超過 {MAX_COLORS}")
    for f in fails:
        print("FAIL", f)
    print("PASS" if not fails else f"{len(fails)} 項不過")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
