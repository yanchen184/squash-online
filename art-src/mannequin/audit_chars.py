"""量四位像素角色每個狀態、每個朝向的頭部擺動、面向、持拍手與腳底（單位：原生像素，格子 88×80）。

頭部：不透明遮罩做 3×3 開運算（細外框、球拍框、握把、手臂消失），取最大連通塊，最上方 HEAD_ROWS 列的 x 重心。
面向：left／right 的頭部區塊內，膚色重心在頭部重心哪一側；與朝向相反記為面向錯。
持拍手：right 列是右手持拍（近側手）；left 列若與 right 列水平鏡像幾乎相同（MIRROR_SAME 以上），球拍會在左手。
        沒有 left 列的狀態由執行時鏡像 right 列，同樣是左手持拍。
腳底：每格最低不透明列與 FOOT_ROW 的差。

用法：
  python audit_chars.py                          # 量工作樹的 assets/art/players
  python audit_chars.py --ref 3b10730            # 量 git 版本
  python audit_chars.py --json out.json --overlay <dir>
"""
from __future__ import annotations

import argparse
import io
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
PLAYERS = ("baobo", "dada", "jimmy", "xiaobai")
UPSCALE = 4
CELL_W, CELL_H = 88, 80
FOOT_ROW = 77
HEAD_ROWS = 8
FACE_ROWS = 12
MIRROR_SAME = 0.9
HAIR_SUM = 140
HAIR_MIN = 15
OPEN_SIZE = 5
FACE_MIN = 1.5


def skin(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    return (r > 150) & (r > g + 15) & (g > b) & (r - b > 45)


def _read(ref: str | None, rel: str) -> bytes:
    if ref is None:
        return (ROOT / rel).read_bytes()
    return subprocess.run(["git", "show", f"{ref}:{rel}"], cwd=ROOT, check=True, capture_output=True).stdout


def load(player: str, ref: str | None = None) -> dict[str, dict[str, list[np.ndarray]]]:
    """{state: {facing: [原生 88×80 RGBA 幀]}}"""
    table = json.loads(_read(ref, f"assets/art/players/{player}.json"))
    out: dict[str, dict[str, list[np.ndarray]]] = {}
    for state, st in table["states"].items():
        sheet = np.array(Image.open(io.BytesIO(_read(ref, f"assets/art/{st['file']}"))).convert("RGBA"))
        rows: dict[str, dict[int, np.ndarray]] = {}
        for r in st["rects"]:
            cell = sheet[r["y"]:r["y"] + r["h"]:UPSCALE, r["x"]:r["x"] + r["w"]:UPSCALE].copy()
            cell[cell[..., 3] == 0] = 0
            rows.setdefault(r["facing"], {})[r["index"]] = cell
        out[state] = {f: [d[i] for i in sorted(d)] for f, d in rows.items()}
    return out


def head_blob(c: np.ndarray) -> np.ndarray | None:
    """頭部區塊遮罩：OPEN_SIZE 方塊開運算（去掉手臂與球拍這類細長部位）後最大連通塊的最上方 FACE_ROWS 列。"""
    opened = ndimage.binary_opening(c[..., 3] > 0, structure=np.ones((OPEN_SIZE, OPEN_SIZE)))
    lab, n = ndimage.label(opened)
    if n == 0:
        return None
    body = lab == (1 + int(np.argmax(ndimage.sum(opened, lab, range(1, n + 1)))))
    top = int(np.nonzero(body.any(1))[0].min())
    blob = np.zeros_like(body)
    blob[top:top + FACE_ROWS] = body[top:top + FACE_ROWS]
    return blob


def head_x(c: np.ndarray) -> tuple[float, float] | None:
    """頭髮重心：近黑色（RGB 和 < HAIR_SUM）侵蝕 1 格後落在頭部區塊內的像素，最上方 HEAD_ROWS 列的重心。
    沒有頭髮像素（光頭、帽子）時改用頭部區塊最上方 HEAD_ROWS 列。"""
    blob = head_blob(c)
    if blob is None:
        return None
    dark = (c[..., 3] > 0) & (c[..., :3].astype(int).sum(-1) < HAIR_SUM)
    near = ndimage.binary_dilation(blob, iterations=1)
    hair = ndimage.binary_erosion(dark) & near
    if hair.sum() < HAIR_MIN:
        hair = dark & near
    src = hair if hair.sum() >= HAIR_MIN else blob
    top = int(np.nonzero(src.any(1))[0].min())
    ys, xs = np.nonzero(src[top:top + HEAD_ROWS])
    return float(xs.mean()), float(ys.mean() + top)


def face_side(c: np.ndarray) -> float:
    """頭部區塊中、頭髮 x 範圍內的膚色重心減頭部重心（正值 = 臉朝右）。膚色太少回傳 0。
    只取頭髮 x 範圍，舉到頭旁的手臂不算進來。"""
    blob = head_blob(c)
    if blob is None:
        return 0.0
    xs = np.nonzero(blob)[1]
    s = blob & skin(c[..., :3])
    s[:, : xs.min()] = False
    s[:, xs.max() + 1:] = False
    s[:, : max(0, int(np.percentile(xs, 5)))] = False
    s[:, int(np.percentile(xs, 95)) + 1:] = False
    if s.sum() < 4:
        return 0.0
    return float(np.nonzero(s)[1].mean() - xs.mean())


def foot_row(c: np.ndarray) -> int:
    return int(np.nonzero((c[..., 3] > 0).any(1))[0].max())


def mirror_similarity(left: np.ndarray, right: np.ndarray) -> float:
    """left 與 right 水平鏡像在最佳水平平移下的同色像素比例（IoU）。"""
    m = right[:, ::-1]
    la = left[..., 3] > 0
    best = 0.0
    for dx in range(-8, 9):
        mm = np.roll(m, dx, axis=1)
        ma = mm[..., 3] > 0
        same = la & ma & (np.abs(left[..., :3].astype(int) - mm[..., :3]).sum(-1) < 10)
        best = max(best, float(same.sum()) / max(1, int((la | ma).sum())))
    return best


def audit_state(rows: dict[str, list[np.ndarray]]) -> dict:
    res: dict = {"facings": {}}
    for facing, frames in rows.items():
        xs = np.array([h[0] for h in (head_x(f) for f in frames) if h])
        med = float(np.median(xs))
        dev = np.abs(xs - med)
        wrong_face = []
        if facing in ("left", "right"):
            sign = 1 if facing == "right" else -1
            wrong_face = [i for i, f in enumerate(frames) if face_side(f) * sign < -FACE_MIN]
        feet = [foot_row(f) for f in frames]
        res["facings"][facing] = {
            "head_range": round(float(np.ptp(xs)), 2),
            "head_max_dev": round(float(dev.max()), 2),
            "head_mean_dev": round(float(dev.mean()), 2),
            "wrong_face": wrong_face,
            "foot_dev": max(abs(y - FOOT_ROW) for y in feet),
        }
    if "left" in rows:
        sims = [mirror_similarity(lf, rf) for lf, rf in zip(rows["left"], rows["right"])]
        res["left_mirrored"] = [i for i, s in enumerate(sims) if s >= MIRROR_SAME]
        res["left_source"] = "drawn"
    else:
        res["left_mirrored"] = list(range(len(rows["right"])))
        res["left_source"] = "runtime-mirror"
    fs = res["facings"].values()
    res["head_range"] = max(f["head_range"] for f in fs)
    res["head_max_dev"] = max(f["head_max_dev"] for f in fs)
    res["head_mean_dev"] = round(float(np.mean([f["head_mean_dev"] for f in fs])), 2)
    res["wrong_face"] = sum(len(f["wrong_face"]) for f in fs)
    res["wrong_hand"] = len(res["left_mirrored"])
    res["foot_dev"] = max(f["foot_dev"] for f in fs)
    return res


def overlay(rows: dict[str, list[np.ndarray]], out: Path, scale: int = 3) -> None:
    facings = [f for f in ("back", "front", "left", "right") if f in rows]
    n = max(len(v) for v in rows.values())
    img = Image.new("RGBA", (CELL_W * scale * n, CELL_H * scale * len(facings)), (120, 140, 120, 255))
    d = ImageDraw.Draw(img)
    for row, facing in enumerate(facings):
        xs = [(h[0] if h else float('nan')) for h in (head_x(c) for c in rows[facing])]
        med = float(np.nanmedian(xs))
        for i, c in enumerate(rows[facing]):
            x0, y0 = i * CELL_W * scale, row * CELL_H * scale
            img.alpha_composite(Image.fromarray(c).resize((CELL_W * scale, CELL_H * scale), Image.NEAREST), (x0, y0))
            d.line([x0 + med * scale, y0, x0 + med * scale, y0 + 12 * scale], fill=(0, 200, 255), width=1)
            hx = x0 + xs[i] * scale
            d.line([hx, y0, hx, y0 + 20 * scale], fill=(255, 0, 0), width=2)
            d.line([x0, y0 + FOOT_ROW * scale, x0 + CELL_W * scale, y0 + FOOT_ROW * scale], fill=(255, 0, 255))
    img.convert("RGB").save(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", default=None, help="git ref；不給 = 工作樹")
    ap.add_argument("--players", nargs="*", default=list(PLAYERS))
    ap.add_argument("--json", type=Path)
    ap.add_argument("--overlay", type=Path, help="輸出每個狀態的頭部標記圖到此資料夾")
    a = ap.parse_args()
    report: dict = {}
    for p in a.players:
        data = load(p, a.ref)
        report[p] = {s: audit_state(rows) for s, rows in data.items()}
        if a.overlay:
            a.overlay.mkdir(parents=True, exist_ok=True)
            for s, rows in data.items():
                overlay(rows, a.overlay / f"{p}-{s}.png")
    print(f"{'player':8} {'state':11} {'range':>6} {'maxdev':>6} {'mean':>5} {'face':>4} {'hand':>4} {'foot':>4}")
    for p, states in report.items():
        for s, r in states.items():
            print(f"{p:8} {s:11} {r['head_range']:6.2f} {r['head_max_dev']:6.2f} {r['head_mean_dev']:5.2f} "
                  f"{r['wrong_face']:4d} {r['wrong_hand']:4d} {r['foot_dev']:4d}")
    if a.json:
        a.json.write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
