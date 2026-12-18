"""量測球員幀表的「晃」：逐角色、逐狀態、逐朝向、逐幀。

量的東西（全部以原生像素計，幀表是原生 88x80 最近鄰放大 4 倍）：
- 腳底：最低一列不透明像素的 y（相對錨點列 77）、最低 3 列不透明像素的 x 平均（相對錨點 x 44）
- 外框：非透明像素 bbox 的高、寬
- 頭頂：最高一列的 y、最高 6 列的 x 平均
- 身體中心：所有不透明像素 x 的中位數（相對錨點 x）；身體大小：不透明像素數的平方根
- 臉朝向：頭部（bbox 上方 22%）膚色像素比例，與同角色同朝向的 idle 中位數比較
- 幀間：相鄰幀（循環動作含尾接頭）的腳底位移、身高變化率、頭部跳動

用法：
  python scripts/art/anim_audit.py                       # 量 assets/art/players，印表並寫 JSON
  python scripts/art/anim_audit.py --assets <dir> --json <path> --md <path>
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PIXEL_PLAYERS = ["baobo", "dada", "jimmy", "xiaobai"]
SCALE = 4
FOOT_ROWS = 3
HEAD_ROWS = 6
HEAD_PART = 0.22


def native(cell: np.ndarray) -> np.ndarray:
    return cell[SCALE // 2 :: SCALE, SCALE // 2 :: SCALE]


def skin_mask(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    return (r > 170) & (r > g) & (g > b) & (r - b > 40)


def frame_metrics(cell: np.ndarray, anchor: tuple[float, float]) -> dict | None:
    """cell：原生像素 RGBA。anchor：原生座標錨點（x, 腳底列）。"""
    alpha = cell[..., 3] > 0
    ys, xs = np.nonzero(alpha)
    if len(ys) == 0:
        return None
    top, bottom = int(ys.min()), int(ys.max())
    left, right = int(xs.min()), int(xs.max())
    foot_x = float(xs[ys >= bottom - FOOT_ROWS + 1].mean())
    head_x = float(xs[ys <= top + HEAD_ROWS - 1].mean())
    height = bottom - top + 1
    head_rows = alpha[top : top + max(1, int(round(height * HEAD_PART)))]
    head_rgb = cell[top : top + head_rows.shape[0], :, :3]
    opaque = head_rows.sum()
    skin = float((skin_mask(head_rgb) & head_rows).sum() / opaque) if opaque else 0.0
    return {
        "top": top,
        "bottom": bottom,
        "height": height,
        "width": right - left + 1,
        "foot_dx": round(foot_x - anchor[0], 2),
        "foot_dy": bottom - anchor[1],
        "head_x": round(head_x - anchor[0], 2),
        "head_y": top,
        "skin": round(skin, 3),
        "body_x": round(float(np.median(xs)) - anchor[0], 2),
        "size": round(math.sqrt(len(xs)), 2),
    }


def load_table(assets: Path, pid: str) -> dict:
    return json.loads((assets / "players" / f"{pid}.json").read_text(encoding="utf-8"))


def measure_player(assets: Path, pid: str) -> dict:
    table = load_table(assets, pid)
    ax = table["anchor"]["x"] / SCALE
    ay = math.floor(table["anchor"]["y"] / SCALE)
    out: dict = {}
    for state, sheet in table["states"].items():
        img = np.asarray(Image.open(assets / sheet["file"]).convert("RGBA"))
        per_facing: dict = {}
        for facing in table["facings"]:
            rects = sorted((r for r in sheet["rects"] if r["facing"] == facing), key=lambda r: r["index"])
            frames = [frame_metrics(native(img[r["y"] : r["y"] + r["h"], r["x"] : r["x"] + r["w"]]), (ax, ay)) for r in rects]
            per_facing[facing] = frames
        out[state] = {"fps": sheet["fps"], "loop": sheet["loop"], "frames": per_facing}
    return out


def pair_stats(frames: list[dict], loop: bool) -> dict:
    """相鄰幀的跳動；循環動作含最後一幀接回第一幀。"""
    pairs = list(zip(frames, frames[1:]))
    if loop and len(frames) > 1:
        pairs.append((frames[-1], frames[0]))
    if not pairs:
        return {"foot_jump": 0.0, "height_jump": 0.0, "head_jump": 0.0, "body_jump": 0.0, "worst_pair": None}
    foot = [math.hypot(b["foot_dx"] - a["foot_dx"], b["foot_dy"] - a["foot_dy"]) for a, b in pairs]
    hgt = [abs(b["height"] - a["height"]) / max(a["height"], 1) for a, b in pairs]
    head = [math.hypot(b["head_x"] - a["head_x"], b["head_y"] - a["head_y"]) for a, b in pairs]
    body = [abs(b["body_x"] - a["body_x"]) for a, b in pairs]
    worst = int(np.argmax(np.array(foot) / 4 + np.array(hgt) * 10 + np.array(head) / 6))
    return {
        "foot_jump": round(max(foot), 2),
        "foot_jump_mean": round(float(np.mean(foot)), 2),
        "height_jump": round(max(hgt), 3),
        "height_jump_mean": round(float(np.mean(hgt)), 3),
        "head_jump": round(max(head), 2),
        "head_jump_mean": round(float(np.mean(head)), 2),
        "body_jump": round(max(body), 2),
        "body_jump_mean": round(float(np.mean(body)), 2),
        "worst_pair": [worst, (worst + 1) % len(frames)],
    }


def summarize(data: dict) -> list[dict]:
    rows = []
    for pid, states in data.items():
        idle_skin = {f: float(np.median([m["skin"] for m in fr])) for f, fr in states["idle"]["frames"].items()}
        idle_h = float(np.median([m["height"] for fr in states["idle"]["frames"].values() for m in fr]))
        for state, info in states.items():
            for facing, frames in info["frames"].items():
                frames = [m for m in frames if m]
                ps = pair_stats(frames, info["loop"])
                foot_off = [math.hypot(m["foot_dx"], m["foot_dy"]) for m in frames]
                face_bad = [i for i, m in enumerate(frames) if abs(m["skin"] - idle_skin[facing]) > 0.25]
                heights = [m["height"] for m in frames]
                sizes = [m["size"] for m in frames]
                med_size = float(np.median(sizes))
                body = [m["body_x"] for m in frames]
                rows.append({
                    "player": pid,
                    "state": state,
                    "facing": facing,
                    "fps": info["fps"],
                    "foot_off_max": round(max(foot_off), 2),
                    "foot_off_mean": round(float(np.mean(foot_off)), 2),
                    "height_med_vs_idle": round(float(np.median(heights)) / idle_h, 3),
                    "height_range": round((max(heights) - min(heights)) / idle_h, 3),
                    "body_drift": round(max(body) - min(body), 2),
                    "size_dev": round(max(abs(z / med_size - 1) for z in sizes), 3),
                    **ps,
                    "face_off_frames": face_bad,
                })
    return rows


def severity(r: dict) -> float:
    return r["body_jump"] / 3 + r["size_dev"] * 10 + r["foot_jump"] / 4 + r["height_jump"] * 10 + r["head_jump"] / 6 + len(r["face_off_frames"]) * 0.5 + r["foot_off_max"] / 4


def to_markdown(rows: list[dict], top: int = 40) -> str:
    head = "| 角色 | 狀態 | 朝向 | 身體漂移 | 身體跳動max/avg | 大小偏差 | 腳底偏移max/avg | 腳底跳動max/avg | 身高跳動max/avg | 頭部跳動max/avg | 身高中位/idle | 臉朝向異常幀 | 最差相鄰幀 |\n"
    head += "|---|---|---|---|---|---|---|---|---|---|---|---|---|\n"
    lines = []
    for r in sorted(rows, key=severity, reverse=True)[:top]:
        lines.append(
            f"| {r['player']} | {r['state']} | {r['facing']} | {r['body_drift']} | {r['body_jump']}/{r['body_jump_mean']} | {r['size_dev']:.1%} | {r['foot_off_max']}/{r['foot_off_mean']} | "
            f"{r['foot_jump']}/{r['foot_jump_mean']} | {r['height_jump']:.1%}/{r['height_jump_mean']:.1%} | "
            f"{r['head_jump']}/{r['head_jump_mean']} | {r['height_med_vs_idle']:.2f} | {r['face_off_frames'] or ''} | {r['worst_pair']} |"
        )
    return head + "\n".join(lines) + "\n"


def totals(rows: list[dict]) -> dict:
    keys = ["body_drift", "body_jump", "size_dev", "foot_off_max", "foot_jump", "height_jump", "head_jump"]
    out = {}
    for k in keys:
        vals = [r[k] for r in rows]
        out[k] = {"max": round(max(vals), 3), "mean": round(float(np.mean(vals)), 3)}
    out["face_off_frames"] = sum(len(r["face_off_frames"]) for r in rows)
    out["height_med_vs_idle"] = {"min": min(r["height_med_vs_idle"] for r in rows), "max": max(r["height_med_vs_idle"] for r in rows)}
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--assets", type=Path, default=ROOT / "assets" / "art")
    ap.add_argument("--json", type=Path)
    ap.add_argument("--md", type=Path)
    ap.add_argument("--top", type=int, default=40)
    args = ap.parse_args()
    data = {pid: measure_player(args.assets, pid) for pid in PIXEL_PLAYERS}
    rows = summarize(data)
    result = {"totals": totals(rows), "rows": rows, "frames": data}
    md = to_markdown(rows, args.top)
    print(json.dumps(result["totals"], ensure_ascii=False, indent=1))
    print(md)
    if args.json:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")
    if args.md:
        args.md.parent.mkdir(parents=True, exist_ok=True)
        args.md.write_text(md, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
