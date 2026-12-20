"""各角色球拍遮罩：球拍色膨脹 1 格後圍出的封閉區是拍面，拍面連同拍框、外框，再沿深色握把長到手。"""
from __future__ import annotations

import numpy as np
from scipy import ndimage

RACKET_COLORS: dict[str, list[tuple[int, int, int]]] = {
    "baobo": [(218, 240, 64), (198, 237, 46), (172, 193, 111)],
    "dada": [(252, 215, 59), (199, 182, 128), (181, 159, 99)],
    "jimmy": [(41, 191, 210), (45, 221, 237), (39, 163, 184), (36, 134, 155), (30, 103, 128), (119, 210, 225)],
    "xiaobai": [(211, 94, 23), (215, 120, 46)],
}
OUTLINE = (27, 22, 38)
FACE_MIN = 4
RIM_MIN = 4
CROSS = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], bool)


def _is(rgb: np.ndarray, cols: list[tuple[int, int, int]]) -> np.ndarray:
    c = np.array(cols, np.int16)
    return (np.abs(rgb[..., None, :].astype(np.int16) - c).sum(-1) == 0).any(-1)


def skin(rgb: np.ndarray) -> np.ndarray:
    r, g, b = (rgb[..., i].astype(int) for i in range(3))
    return (r > 190) & (r > g + 25) & (g > b) & (r - b > 60)


def racket_mask(cell: np.ndarray, player: str) -> np.ndarray | None:
    """球拍（拍面、拍框、外框、握把）遮罩；找不到拍面回傳 None。"""
    alpha = cell[..., 3] > 0
    rgb = cell[..., :3]
    col = _is(rgb, RACKET_COLORS[player]) & alpha
    ring = ndimage.binary_dilation(col, structure=CROSS)
    filled_face = ndimage.binary_fill_holes(ring) & ~ring
    hole_face = ndimage.binary_fill_holes(alpha) & ~alpha
    face = filled_face | hole_face
    lab, n = ndimage.label(face)
    if n == 0:
        return None
    near_col = ndimage.binary_dilation(col, structure=np.ones((3, 3)), iterations=2)
    scores = []
    for k in range(1, n + 1):
        comp = lab == k
        rim = ndimage.binary_dilation(comp, structure=np.ones((3, 3)), iterations=2) & ~comp
        scores.append((int((rim & col).sum()) if comp.sum() >= FACE_MIN and (comp & near_col).any() else 0, k))
    best, k = max(scores)
    if best < RIM_MIN:
        return None
    face = lab == k
    frame = ndimage.binary_dilation(face, structure=np.ones((3, 3)), iterations=3) & col
    frame_lab, _ = ndimage.label(ndimage.binary_dilation(col, structure=np.ones((3, 3))))
    ids = set(np.unique(frame_lab[frame])) - {0}
    frame = np.isin(frame_lab, list(ids)) & col
    head = ndimage.binary_fill_holes(frame | face)
    mask = ndimage.binary_dilation(head, structure=np.ones((3, 3))) & alpha & ~skin(rgb)
    is_skin = skin(rgb) & alpha
    dark = alpha & ~is_skin & (rgb.astype(int).sum(-1) < 330)
    grow = mask.copy()
    for _ in range(6):
        nxt = ndimage.binary_dilation(grow, structure=np.ones((3, 3))) & (dark | col)
        if (nxt & ~grow).sum() == 0:
            break
        touching = ndimage.binary_dilation(nxt & ~grow, structure=np.ones((3, 3))) & is_skin
        grow |= nxt
        if touching.any():
            break
    return grow
