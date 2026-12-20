"""以舊版手繪幀為底，產出 post.py 吃的 fixed/<anim>-<facing>-<i>.png。

back／front／right：取舊版 sheet 的原生 88×80 幀，不改像素。
left：舊版只有 right，鏡像後球拍會跑到左手（近側手臂）。
      run：球拍從近側手拿掉，接到遠側那隻往前擺的手（右手），畫在身體後面。
      dive：球拍留在前伸方向、上移 1 像素並畫在身體後面（遠側手持拍）。
dive 舊版 8 幀，--frames 7 去掉與前一幀差異最小的一幀。
之後由 post.py 的 align_group 鎖頭部 x、腳底貼第 77 列、整組對齊 idle。

用法：python rebase.py <work_dir> run；python rebase.py <work_dir> dive --frames 7
舊版 sheet 取自 git：OLD_REF:assets/art/players/baobo/<anim>.webp
"""
from __future__ import annotations

import argparse
import io
import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
OLD_REF = "6f7039d"  # PR #58 之前的 main：舊版手繪 run／dive
UPSCALE = 4
CELL_W, CELL_H = 88, 80
OLD_FACINGS = ("back", "front", "right")
LIME = np.array([(218, 240, 64), (198, 237, 46), (172, 193, 111)])
OUTLINE = np.array([27, 22, 38])


def _git_bytes(path: str) -> bytes:
    return subprocess.run(["git", "show", f"{OLD_REF}:{path}"], cwd=ROOT, check=True, capture_output=True).stdout


def old_frames(anim: str) -> dict[str, list[np.ndarray]]:
    table = json.loads(_git_bytes("assets/art/players/baobo.json"))
    st = table["states"][anim]
    sheet = np.array(Image.open(io.BytesIO(_git_bytes(f"assets/art/players/baobo/{anim}.webp"))).convert("RGBA"))
    out: dict[str, list[np.ndarray]] = {}
    for r in sorted(st["rects"], key=lambda r: (r["facing"], r["index"])):
        cell = sheet[r["y"]:r["y"] + r["h"], r["x"]:r["x"] + r["w"]][::UPSCALE, ::UPSCALE].copy()
        cell[cell[..., 3] == 0] = 0
        out.setdefault(r["facing"], []).append(cell)
    return out


def _is(rgb: np.ndarray, cols: np.ndarray) -> np.ndarray:
    return (np.abs(rgb[..., None, :].astype(np.int16) - cols.astype(np.int16)).sum(-1) == 0).any(-1)


def _skin(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    return (r > 190) & (r > g + 25) & (g > b) & (r - b > 60)


def racket_mask(cell: np.ndarray) -> tuple[np.ndarray, tuple[int, int]] | None:
    """球拍（拍框、網線、外框、握把）的遮罩與握把末端（原生座標 y, x）。找不到拍框回傳 None。"""
    alpha = cell[..., 3] > 0
    lime = _is(cell[..., :3], LIME) & alpha
    # 拍框中間是透明的：找輪廓內被拍框（螢光色）圍住的透明洞
    holes = ndimage.binary_fill_holes(alpha) & ~alpha
    lab, n = ndimage.label(holes)
    best, best_score = 0, 0.0
    for k in range(1, n + 1):
        hole = lab == k
        rim = ndimage.binary_dilation(hole, structure=np.ones((3, 3))) & ~hole
        score = lime[rim].mean() * min(int(hole.sum()), 6)
        if score > best_score:
            best, best_score = k, score
    if best == 0 or best_score < 1.5:
        return None
    hole = lab == best
    near = ndimage.binary_dilation(hole, structure=np.ones((3, 3)), iterations=2)
    head = ndimage.binary_fill_holes((near & (lime | _is(cell[..., :3], OUTLINE[None]))) | hole)
    mask = ndimage.binary_dilation(head & alpha | hole, structure=np.ones((3, 3))) & alpha
    mask &= ~(_skin(cell[..., :3]))
    # 握把：從拍框沿非膚色、非衣服的深色像素往手延伸
    skin = _skin(cell[..., :3]) & alpha
    dark = alpha & ~skin & ~lime & (cell[..., :3].astype(int).sum(-1) < 330)
    grow = mask.copy()
    for _ in range(6):
        nxt = ndimage.binary_dilation(grow, structure=np.ones((3, 3))) & dark
        if (nxt & ~grow).sum() == 0:
            break
        touching_skin = ndimage.binary_dilation(nxt & ~grow, structure=np.ones((3, 3))) & skin
        grow |= nxt
        if touching_skin.any():
            break
    ys, xs = np.nonzero(grow & ~mask) if (grow & ~mask).any() else np.nonzero(mask)
    cy, cx = np.nonzero(head)
    far = int(np.argmax((ys - cy.mean()) ** 2 + (xs - cx.mean()) ** 2))
    return grow, (int(ys[far]), int(xs[far]))


def _reoutline(cell: np.ndarray) -> np.ndarray:
    """移除像素後，外圍露出的非外框像素補一圈外框（畫在透明格上）。"""
    alpha = cell[..., 3] > 0
    inner = alpha & ~_is(cell[..., :3], OUTLINE[None])
    ring = ndimage.binary_dilation(inner, structure=np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]])) & ~alpha
    out = cell.copy()
    out[ring, :3] = OUTLINE
    out[ring, 3] = 255
    return out


def front_fist(cell: np.ndarray, forward: int) -> tuple[int, int] | None:
    """往前擺的那隻手：上半身（頭部以下到身高 60%）最靠前方的膚色塊重心。forward = -1 表示朝左。"""
    alpha = cell[..., 3] > 0
    rows = np.nonzero(alpha.any(1))[0]
    top, bottom = rows.min(), rows.max()
    band = np.zeros_like(alpha)
    band[top + int((bottom - top) * 0.25): top + int((bottom - top) * 0.62)] = True
    skin = _skin(cell[..., :3]) & alpha & band
    lab, n = ndimage.label(skin, structure=np.ones((3, 3)))
    if n == 0:
        return None
    cands = []
    for k in range(1, n + 1):
        ys, xs = np.nonzero(lab == k)
        cands.append((forward * xs.mean(), ys.mean(), xs.mean(), len(xs)))
    cands = [c for c in cands if c[3] >= 3] or cands
    _, y, x, _ = max(cands)
    return int(round(y)), int(round(x))


def swap_to_far_hand(right_cell: np.ndarray, grip_offset: tuple[int, int] = (0, 0)) -> tuple[np.ndarray, str]:
    """right 幀 → left 幀：鏡像、拿掉近側手的球拍、球拍接到前擺的遠側手並畫在身體後面。"""
    cell = right_cell[:, ::-1].copy()
    found = racket_mask(cell)
    if found is None:
        return cell, "no-racket"
    mask, grip = found
    sprite = np.zeros_like(cell)
    sprite[mask] = cell[mask]
    body = cell.copy()
    body[mask] = 0
    body = _reoutline(body)
    fist = front_fist(body, forward=-1)
    if fist is None:
        return cell, "no-fist"
    # 球拍翻成朝前，握把末端接在拳頭
    sprite = sprite[:, ::-1]
    gy, gx = grip[0], CELL_W - 1 - grip[1]
    dy, dx = fist[0] - gy + grip_offset[0], fist[1] - gx + grip_offset[1]
    moved = np.zeros_like(sprite)
    sy, sx = np.nonzero(sprite[..., 3] > 0)
    ty, tx = sy + dy, sx + dx
    ok = (ty >= 0) & (ty < CELL_H) & (tx >= 0) & (tx < CELL_W)
    moved[ty[ok], tx[ok]] = sprite[sy[ok], sx[ok]]
    out = moved.copy()
    body_alpha = body[..., 3] > 0
    out[body_alpha] = body[body_alpha]
    return out, f"grip{grip}->fist{fist}"


def racket_behind(right_cell: np.ndarray, lift: int = 1) -> tuple[np.ndarray, str]:
    """right 幀 → left 幀（飛撲）：鏡像，球拍留在前伸方向、上移 lift 像素並畫在身體後面，成為遠側手持拍。"""
    cell = right_cell[:, ::-1].copy()
    found = racket_mask(cell)
    if found is None:
        return cell, "no-racket"
    mask, grip = found
    body = cell.copy()
    body[mask] = 0
    body = _reoutline(body)
    out = np.zeros_like(cell)
    sy, sx = np.nonzero(mask)
    ty = sy - lift
    ok = ty >= 0
    out[ty[ok], sx[ok]] = cell[sy[ok], sx[ok]]
    body_alpha = body[..., 3] > 0
    out[body_alpha] = body[body_alpha]
    return out, f"behind grip{grip}"


def pick_dive_frames(frames: list[np.ndarray], keep: int) -> list[int]:
    """去掉與前一幀差最少的幀，直到剩 keep 幀（第 0 幀與最後一幀保留）。"""
    idx = list(range(len(frames)))
    while len(idx) > keep:
        diffs = [((frames[idx[i]][..., 3] > 0) ^ (frames[idx[i - 1]][..., 3] > 0)).sum() for i in range(1, len(idx) - 1)]
        idx.pop(1 + int(np.argmin(diffs)))
    return idx


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("work", type=Path)
    ap.add_argument("anim", choices=["run", "dive"])
    ap.add_argument("--frames", type=int, default=0, help="輸出幀數；0 = 與舊版相同")
    a = ap.parse_args()
    old = old_frames(a.anim)
    n_old = len(old["right"])
    keep = pick_dive_frames(old["right"], a.frames) if a.frames and a.frames < n_old else list(range(n_old))
    fixed = a.work / "fixed"
    fixed.mkdir(parents=True, exist_ok=True)
    log = {"keep": keep}
    for facing in OLD_FACINGS:
        for i, k in enumerate(keep):
            Image.fromarray(old[facing][k], "RGBA").save(fixed / f"{a.anim}-{facing}-{i}.png")
    for i, k in enumerate(keep):
        cell, note = (swap_to_far_hand if a.anim == "run" else racket_behind)(old["right"][k])
        log[f"left-{i}"] = note
        Image.fromarray(cell, "RGBA").save(fixed / f"{a.anim}-left-{i}.png")
    print(json.dumps(log, ensure_ascii=False))


if __name__ == "__main__":
    main()
