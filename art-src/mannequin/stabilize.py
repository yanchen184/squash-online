"""四位像素角色的動作穩定化：只做對齊與持拍手修正，不重畫。

1. ROW_SWAPS 列出的狀態交換 left／right 兩列（面向畫反）。
2. left 列與 right 列鏡像相同（audit_chars.MIRROR_SAME 以上）或沒有 left 列的狀態：
   由 right 鏡像產生 left，球拍留在原位、上移 1 像素並畫在身體後面（與遠側身體重疊處被身體蓋住）。
   手臂姿勢仍是鏡像。偵測不到球拍的幀保留純鏡像，記在輸出的 notes。
3. 頭部 x 全距超過 HEAD_LIMIT 的狀態，每個朝向的每幀頭部 x（audit_chars.head_x）對齊該朝向中位數，
   位移量受限於不裁切內容（殘差記在 notes）；再整組平移，讓身體 x 中位數的中位數等於 idle 該朝向的值。
   垂直位置不動。
4. 沒有 left 列的狀態新增 left 為第 4 列（y = 3 × 格高）。

用法：
  python stabilize.py <work_dir>            # 只輸出預覽與 notes.json
  python stabilize.py <work_dir> --write    # 同時覆寫 assets/art/players/<角色>/<狀態>.webp 與 <角色>.json
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

import audit_chars as ac
import racket

ROOT = Path(__file__).resolve().parents[2]
PLAYER_DIR = ROOT / "assets" / "art" / "players"
UPSCALE = 4
CELL_W, CELL_H = 88, 80
HEAD_LIMIT = 1.0
SKIP = {("baobo", "run"), ("baobo", "dive")}
ROW_SWAPS = {("jimmy", "celebrate")}
ROW_ORDER = ("back", "front", "left", "right")
OUTLINE = np.array(racket.OUTLINE)
CROSS = racket.CROSS


def _reoutline(cell: np.ndarray) -> np.ndarray:
    """移除像素後，外圍露出的非外框像素補一圈外框（畫在透明格上）。"""
    alpha = cell[..., 3] > 0
    inner = alpha & ~racket._is(cell[..., :3], [racket.OUTLINE])
    ring = ndimage.binary_dilation(inner, structure=CROSS) & ~alpha
    out = cell.copy()
    out[ring, :3] = OUTLINE
    out[ring, 3] = 255
    return out


def _paste(dst: np.ndarray, src: np.ndarray, dy: int, dx: int) -> None:
    sy, sx = np.nonzero(src[..., 3] > 0)
    ty, tx = sy + dy, sx + dx
    ok = (ty >= 0) & (ty < CELL_H) & (tx >= 0) & (tx < CELL_W)
    dst[ty[ok], tx[ok]] = src[sy[ok], sx[ok]]


def racket_behind(right: np.ndarray, player: str, lift: int = 1) -> tuple[np.ndarray, str]:
    cell = right[:, ::-1].copy()
    mask = racket.racket_mask(cell, player)
    if mask is None:
        return cell, "mirror:no-racket"
    body = cell.copy()
    body[mask] = 0
    body = _reoutline(body)
    sprite = np.zeros_like(cell)
    sprite[mask] = cell[mask]
    bottom = np.nonzero((cell[..., 3] > 0).any(1))[0].max()
    if np.nonzero(mask.any(1))[0].max() >= bottom:
        lift = 0
    out = np.zeros_like(cell)
    _paste(out, sprite, -lift, 0)
    b = body[..., 3] > 0
    out[b] = body[b]
    return out, "behind"


def fix_left(rows: dict[str, list[np.ndarray]], player: str) -> tuple[list[np.ndarray] | None, list[str]]:
    """回傳新的 left 列（None = 不需要改）與每幀說明。"""
    rights = rows["right"]
    if "left" in rows:
        mirrored = [ac.mirror_similarity(l, r) >= ac.MIRROR_SAME for l, r in zip(rows["left"], rights)]
        if not any(mirrored):
            return None, []
    else:
        mirrored = [True] * len(rights)
    out, notes = [], []
    for i, r in enumerate(rights):
        if not mirrored[i]:
            out.append(rows["left"][i])
            notes.append("drawn")
            continue
        cell, note = racket_behind(r, player)
        out.append(cell)
        notes.append(note)
    return out, notes


def _body_x(a: np.ndarray) -> float:
    return float(np.median(np.nonzero(a[..., 3] > 0)[1]))


def _clamp_dx(a: np.ndarray, dx: int) -> int:
    cols = np.nonzero((a[..., 3] > 0).any(0))[0]
    return int(max(-cols.min(), min(CELL_W - 1 - cols.max(), dx)))


def _shift_x(a: np.ndarray, dx: int) -> np.ndarray:
    out = np.zeros_like(a)
    if dx >= 0:
        out[:, dx:] = a[:, : CELL_W - dx]
    else:
        out[:, : CELL_W + dx] = a[:, -dx:]
    return out


def lock_heads(frames: list[np.ndarray], ref_x: float) -> tuple[list[np.ndarray], list[str]]:
    """Shift each frame so its head x lands on one shared column T.

    T starts where the row's body median meets ref_x, then moves into the range
    every frame can reach without cropping; if no such range exists, T minimises
    the largest crop overshoot and the affected frames are noted as clamp.
    """
    heads = [ac.head_x(f) for f in frames]
    valid = [(f, h[0]) for f, h in zip(frames, heads) if h]
    if not valid:
        return frames, ["no-head"] * len(frames)
    cols = [np.nonzero((f[..., 3] > 0).any(0))[0] for f, _ in valid]
    lo = max(-c.min() + hx for c, (_, hx) in zip(cols, valid))
    hi = min(CELL_W - 1 - c.max() + hx for c, (_, hx) in zip(cols, valid))
    target = ref_x - float(np.median([_body_x(f) - hx for f, hx in valid]))
    target = min(max(target, lo), hi) if lo <= hi else (lo + hi) / 2
    placed, notes = [], []
    for f, h in zip(frames, heads):
        want = round(target - h[0]) if h else 0
        dx = _clamp_dx(f, want)
        placed.append(_shift_x(f, dx))
        notes.append(f"dx{dx}" + (f" clamp{want - dx}" if dx != want else "") + ("" if h else " no-head"))
    return placed, notes


def idle_ref(data: dict[str, dict[str, list[np.ndarray]]], facing: str) -> float:
    idle = data["idle"]
    if facing in idle:
        return float(np.median([_body_x(f) for f in idle[facing]]))
    return CELL_W - 1 - float(np.median([_body_x(f) for f in idle["right"]]))


def stabilize_player(player: str) -> tuple[dict[str, dict[str, list[np.ndarray]]], dict]:
    data = ac.load(player)
    refs = {f: idle_ref(data, f) for f in ROW_ORDER}
    result, notes = {}, {}
    for state, rows in data.items():
        if (player, state) in SKIP:
            continue
        rows = dict(rows)
        log: dict = {}
        if (player, state) in ROW_SWAPS:
            rows["left"], rows["right"] = rows["right"], rows["left"]
            log["swap"] = "left<->right"
        new_left, hand = fix_left(rows, player)
        if new_left is not None:
            rows["left"] = new_left
            log["hand"] = hand
        if ac.audit_state(rows)["head_range"] > HEAD_LIMIT:
            for facing in [f for f in ROW_ORDER if f in rows]:
                rows[facing], log[f"head-{facing}"] = lock_heads(rows[facing], refs[facing])
        if log:
            result[state] = rows
            notes[state] = log
    return result, notes


def write_state(player: str, state: str, rows: dict[str, list[np.ndarray]]) -> None:
    table_path = PLAYER_DIR / f"{player}.json"
    table = json.loads(table_path.read_text(encoding="utf-8"))
    st = table["states"][state]
    cw, ch = CELL_W * UPSCALE, CELL_H * UPSCALE
    old_rows = {r["facing"]: r["y"] // ch for r in st["rects"]}
    order = sorted(old_rows, key=old_rows.get) + [f for f in ROW_ORDER if f in rows and f not in old_rows]
    n = len(rows["right"])
    sheet = Image.new("RGBA", (cw * n, ch * len(order)), (0, 0, 0, 0))
    rects = []
    for row, facing in enumerate(order):
        for i, cell in enumerate(rows[facing]):
            sheet.paste(Image.fromarray(cell, "RGBA").resize((cw, ch), Image.NEAREST), (i * cw, row * ch))
            rects.append({"facing": facing, "index": i, "x": i * cw, "y": row * ch, "w": cw, "h": ch})
    dest = PLAYER_DIR.parent / st["file"]
    sheet.save(dest, "WEBP", lossless=True, quality=100, method=6)
    st.update({"width": sheet.width, "height": sheet.height, "bytes": dest.stat().st_size, "rects": rects})
    table_path.write_text(json.dumps(table, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def preview(before: dict[str, list[np.ndarray]], after: dict[str, list[np.ndarray]], out: Path, scale: int = 2) -> None:
    """上：舊版各列（沒有的列留空）；下：新版各列。"""
    n = len(after["right"])
    facings = [f for f in ROW_ORDER if f in after]
    img = Image.new("RGBA", (CELL_W * scale * n, CELL_H * scale * len(facings) * 2 + 8), (120, 140, 120, 255))
    for block, rows in enumerate((before, after)):
        for r, facing in enumerate(facings):
            for i, c in enumerate(rows.get(facing, [])):
                y0 = (block * len(facings) + r) * CELL_H * scale + block * 8
                img.alpha_composite(Image.fromarray(c).resize((CELL_W * scale, CELL_H * scale), Image.NEAREST),
                                    (i * CELL_W * scale, y0))
    img.convert("RGB").save(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("work", type=Path)
    ap.add_argument("--players", nargs="*", default=list(ac.PLAYERS))
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    a.work.mkdir(parents=True, exist_ok=True)
    all_notes = {}
    for p in a.players:
        before = ac.load(p)
        result, notes = stabilize_player(p)
        all_notes[p] = notes
        for state, rows in result.items():
            preview(before[state], rows, a.work / f"{p}-{state}.png")
            if a.write:
                write_state(p, state, rows)
        print(p, sorted(result))
    (a.work / "notes.json").write_text(json.dumps(all_notes, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
