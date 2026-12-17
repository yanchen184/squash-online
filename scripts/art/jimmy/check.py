"""檢查吉米的 sprite sheet 是否符合像素風交件規格。

用法：python scripts/art/jimmy/check.py
檢查：sheet 尺寸＝幀表、每格腳底線在錨點 y ±4 px、全角色色數 ≤ 24、像素對齊 4×4、alpha 只有 0 或 255。
任何一項失敗時結束碼為 1。
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
TABLE = ROOT / "assets" / "art" / "players" / "jimmy.json"
MAX_COLORS = 24
BLOCK = 4
FEET_TOLERANCE = 4


def main() -> int:
    table = json.loads(TABLE.read_text(encoding="utf-8"))
    cw, ch = table["cellWidth"], table["cellHeight"]
    ax, ay = table["anchor"]["x"], table["anchor"]["y"]
    colors: set[int] = set()
    failures: list[str] = []
    cells = 0
    worst_dy = worst_dx = 0
    for state, info in table["states"].items():
        img = Image.open(ROOT / "assets" / "art" / info["file"])
        if img.mode != "RGBA":
            img = img.convert("RGBA")
        arr = np.asarray(img)
        if (img.width, img.height) != (info["width"], info["height"]) or img.width != cw * info["frames"]:
            failures.append(f"{state}: 尺寸 {img.size} 與幀表 {info['width']}x{info['height']} 不符")
        alpha = arr[..., 3]
        if not np.isin(alpha, (0, 255)).all():
            failures.append(f"{state}: 有半透明像素 {int((~np.isin(alpha, (0, 255))).sum())} 個")
        blocks = arr.reshape(arr.shape[0] // BLOCK, BLOCK, arr.shape[1] // BLOCK, BLOCK, 4)
        if not (blocks == blocks[:, :1, :, :1]).all():
            failures.append(f"{state}: 有像素沒對齊 {BLOCK}x{BLOCK} 格")
        opaque = arr[alpha == 255][:, :3].astype(np.int64)
        colors.update((opaque[:, 0] << 16 | opaque[:, 1] << 8 | opaque[:, 2]).tolist())
        for r in info["rects"]:
            cells += 1
            cell = alpha[r["y"]:r["y"] + r["h"], r["x"]:r["x"] + r["w"]] == 255
            rows = np.nonzero(cell.any(1))[0]
            if rows.size == 0:
                failures.append(f"{state}/{r['facing']}#{r['index']}: 空格")
                continue
            feet = rows.max()
            band = np.nonzero(cell[max(0, feet - 15):feet + 1].any(0))[0]
            dy = int(feet - ay)
            dx = float((band.min() + band.max()) / 2 - ax)
            worst_dy = max(worst_dy, abs(dy))
            worst_dx = max(worst_dx, abs(dx))
            if abs(dy) > FEET_TOLERANCE:
                failures.append(f"{state}/{r['facing']}#{r['index']}: 腳底線 y={feet}，離錨點 {dy:+d} px")
    print(f"狀態 {len(table['states'])} 個：{', '.join(table['states'])}")
    print(f"格子 {cells} 個，腳底線最大偏差 {worst_dy} px（容許 ±{FEET_TOLERANCE}），腳中心水平最大偏差 {worst_dx:.1f} px")
    print(f"全角色色數 {len(colors)}（上限 {MAX_COLORS}）")
    if len(colors) > MAX_COLORS:
        failures.append(f"色數 {len(colors)} > {MAX_COLORS}")
    for line in failures:
        print("FAIL", line)
    print("PASS" if not failures else f"FAIL 共 {len(failures)} 項")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
