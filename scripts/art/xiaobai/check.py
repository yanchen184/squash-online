"""檢查小白幀表與 sprite sheet 是否符合像素風格與遊戲格式。

用法：python scripts/art/xiaobai/check.py
檢查：sheet 尺寸、每格雙腳底線在錨點 ±4 px、全角色色數 ≤ 24、像素對齊 4x4、alpha 只有 0／255、每格非空。
全部通過回傳 0，否則列出失敗項目並回傳 1。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
TABLE = ROOT / "assets" / "art" / "players" / "xiaobai.json"
ASSETS = ROOT / "assets" / "art"
STATES = ["idle", "run", "shuffle", "swing_fore", "swing_back", "lunge", "dive", "serve", "celebrate", "dejected"]
FACINGS = ["back", "front", "left", "right"]
FRAMES, CELL_W, CELL_H, ANCHOR_Y, TOL, BLOCK, MAX_COLORS = 8, 352, 320, 310, 4, 4, 24


def check_cell(cell: np.ndarray) -> list[str]:
    errs = []
    a = cell[..., 3]
    if not np.isin(a, (0, 255)).all():
        errs.append("半透明像素")
    if not (a > 0).any():
        return errs + ["空格"]
    blocks = cell.reshape(CELL_H // BLOCK, BLOCK, CELL_W // BLOCK, BLOCK, 4)
    if not (blocks == blocks[:, :1, :, :1, :]).all():
        errs.append("未對齊 4x4")
    bottom = int(np.nonzero((a > 0).any(1))[0].max())
    if abs(bottom - ANCHOR_Y) > TOL:
        errs.append(f"腳底 y={bottom}")
    return errs


def main() -> int:
    table = json.loads(TABLE.read_text(encoding="utf-8"))
    fails: list[str] = []
    colors: set[tuple[int, int, int]] = set()
    cells = 0
    if (table["cellWidth"], table["cellHeight"]) != (CELL_W, CELL_H):
        fails.append("cell size")
    if (table["anchor"]["x"], table["anchor"]["y"]) != (CELL_W // 2, ANCHOR_Y):
        fails.append("anchor")
    for state in STATES:
        meta = table["states"].get(state)
        if meta is None:
            print(f"[--] {state}: 未交付（走 fallback）")
            continue
        img = np.asarray(Image.open(ASSETS / meta["file"]).convert("RGBA"))
        h, w = img.shape[:2]
        if (w, h) != (CELL_W * FRAMES, CELL_H * len(FACINGS)) or (w, h) != (meta["width"], meta["height"]):
            fails.append(f"{state}: sheet 尺寸 {w}x{h}")
        if meta["frames"] != FRAMES:
            fails.append(f"{state}: frames={meta['frames']}")
        opaque = img[img[..., 3] > 0][:, :3]
        colors |= set(map(tuple, np.unique(opaque, axis=0).tolist()))
        rows = sorted({r["facing"] for r in meta["rects"]})
        state_errs = 0
        for r in meta["rects"]:
            errs = check_cell(img[r["y"]: r["y"] + r["h"], r["x"]: r["x"] + r["w"]])
            cells += 1
            for e in errs:
                fails.append(f"{state}/{r['facing']}#{r['index']}: {e}")
                state_errs += 1
        print(f"[{'OK' if state_errs == 0 else 'NG'}] {state}: {len(meta['rects'])} 格，朝向 {','.join(rows)}")
    if len(colors) > MAX_COLORS:
        fails.append(f"色數 {len(colors)} > {MAX_COLORS}")
    print(f"共 {cells} 格，全角色色數 {len(colors)}（上限 {MAX_COLORS}）")
    if fails:
        print("FAIL")
        for f in fails[:80]:
            print("  ", f)
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
