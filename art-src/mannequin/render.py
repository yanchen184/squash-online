"""把骨架畫成兩張圖：OpenPose 骨架（給 ControlNet）與包柏配色人偶（給 img2img 當底稿）。

畫布 = 成品格（88×80 像素）× SCALE。頭部固定在畫布水平中心，最低點貼齊腳底基準線。
"""
from __future__ import annotations

import math

import numpy as np
from PIL import Image, ImageDraw

from rig import HEAD_R, Pose, Projected, joints, project

CELL_W, CELL_H = 88, 80
ANCHOR_X, BASELINE = 44.0, 77.5
SCALE = 6
BG = (0, 177, 64)

OUTLINE = (27, 22, 38)
SKIN, SKIN_SHADE = (252, 198, 126), (207, 132, 97)
SHIRT, SHIRT_SHADE = (181, 173, 180), (127, 127, 121)
LIME, LIME_DARK = (198, 237, 46), (172, 193, 111)
SHORTS, SHORTS_SHADE = (77, 66, 88), (66, 52, 80)
HAIR = (45, 38, 58)
SOCK = (251, 247, 245)

# controlnet_aux draw_bodypose 的 COCO-18 定義（0 起算）
KEYPOINTS = ["nose", "neck", "r_shoulder", "r_elbow", "r_wrist", "l_shoulder", "l_elbow", "l_wrist",
             "r_hip", "r_knee", "r_ankle", "l_hip", "l_knee", "l_ankle", "r_eye", "l_eye", "r_ear", "l_ear"]
LIMB_SEQ = [(1, 2), (1, 5), (2, 3), (3, 4), (5, 6), (6, 7), (1, 8), (8, 9), (9, 10), (1, 11), (11, 12),
            (12, 13), (1, 0), (0, 14), (14, 16), (0, 15), (15, 17)]
OP_COLORS = [(255, 0, 0), (255, 85, 0), (255, 170, 0), (255, 255, 0), (170, 255, 0), (85, 255, 0), (0, 255, 0),
             (0, 255, 85), (0, 255, 170), (0, 255, 255), (0, 170, 255), (0, 85, 255), (0, 0, 255), (85, 0, 255),
             (170, 0, 255), (255, 0, 255), (255, 0, 170), (255, 0, 85)]


def _face_points(j: dict[str, np.ndarray], pose: Pose) -> dict[str, np.ndarray]:
    p = math.radians(pose.pitch + pose.head_pitch)
    fwd = np.array([math.cos(p), -math.sin(p), 0.0])
    up = np.array([math.sin(p), math.cos(p), 0.0])
    z = np.array([0.0, 0.0, 1.0])
    h = j["head"]
    return {
        "nose": h + fwd * HEAD_R * 0.95 - up * 1.0,
        "r_eye": h + fwd * HEAD_R * 0.8 + up * 0.8 + z * 2.8,
        "l_eye": h + fwd * HEAD_R * 0.8 + up * 0.8 - z * 2.8,
        "r_ear": h + z * HEAD_R * 0.95,
        "l_ear": h - z * HEAD_R * 0.95,
        "face": h + fwd * HEAD_R * 0.55 - up * 1.2,
    }


def solve(pose: Pose, facing: str) -> tuple[dict[str, np.ndarray], Projected]:
    j = joints(pose)
    j.update(_face_points(j, pose))
    return j, project(j, facing)


FORWARD_SIGN = {"right": 1.0, "left": -1.0, "front": 0.0, "back": 0.0}


def to_canvas(pr: Projected, pose: Pose, facing: str) -> dict[str, tuple[float, float]]:
    """頭心 x 對到 ANCHOR_X + lead（往面向方向）；最低的腳／身體點對到 BASELINE。"""
    body = [k for k in pr.xy if not k.startswith("racket")]
    bottom = max(pr.xy[k][1] for k in body) + 1.6  # 鞋底與身體厚度
    hx = pr.xy["head"][0]
    ax = ANCHOR_X + pose.lead * FORWARD_SIGN[facing]
    return {k: ((x - hx + ax) * SCALE, (y - bottom + BASELINE) * SCALE) for k, (x, y) in pr.xy.items()}


def draw_openpose(pose: Pose, facing: str) -> Image.Image:
    j, pr = solve(pose, facing)
    c = to_canvas(pr, pose, facing)
    img = Image.new("RGB", (CELL_W * SCALE, CELL_H * SCALE), (0, 0, 0))
    d = ImageDraw.Draw(img)
    facing_away = pr.depth["face"] > pr.depth["head"]
    hidden = {"nose", "r_eye", "l_eye"} if facing_away else set()
    # 側面時遠側耳朵被頭擋住
    for ear in ("r_ear", "l_ear"):
        if pr.depth[ear] > pr.depth["head"] + HEAD_R * 0.5:
            hidden.add(ear)
    for idx, (a, b) in enumerate(LIMB_SEQ):
        ka, kb = KEYPOINTS[a], KEYPOINTS[b]
        if ka in hidden or kb in hidden:
            continue
        col = tuple(int(v * 0.6) for v in OP_COLORS[idx])
        d.line([c[ka], c[kb]], fill=col, width=4 * SCALE // 3)
    for idx, k in enumerate(KEYPOINTS):
        if k in hidden:
            continue
        x, y = c[k]
        r = 4
        d.ellipse([x - r, y - r, x + r, y + r], fill=OP_COLORS[idx])
    return img


def _capsule(d: ImageDraw.ImageDraw, a: tuple[float, float], b: tuple[float, float], w: float, col: tuple) -> None:
    d.line([a, b], fill=col, width=max(1, int(round(w))))
    r = w / 2
    for x, y in (a, b):
        d.ellipse([x - r, y - r, x + r, y + r], fill=col)


def _lerp(a: tuple[float, float], b: tuple[float, float], t: float) -> tuple[float, float]:
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def draw_mannequin(pose: Pose, facing: str, bg: tuple = BG, with_racket: bool = True) -> Image.Image:
    j, pr = solve(pose, facing)
    c = to_canvas(pr, pose, facing)
    S = SCALE
    img = Image.new("RGB", (CELL_W * S, CELL_H * S), bg)
    d = ImageDraw.Draw(img)
    parts: list[tuple[float, callable]] = []

    def seg(a: str, b: str, w: float, col: tuple, split: list[tuple[float, tuple]] | None = None):
        depth = (pr.depth[a] + pr.depth[b]) / 2

        def paint(o: bool):
            if o:
                _capsule(d, c[a], c[b], (w + 2) * S, OUTLINE)
                return
            if not split:
                _capsule(d, c[a], c[b], w * S, col)
                return
            t0 = 0.0
            for t1, cc in split:
                _capsule(d, _lerp(c[a], c[b], t0), _lerp(c[a], c[b], t1), w * S, cc)
                t0 = t1
        parts.append((depth, paint))

    for s in ("r", "l"):
        shade = s == "l" if facing in ("right",) else s == "r" if facing == "left" else False
        skin = SKIN_SHADE if shade else SKIN
        seg(f"{s}_hip", f"{s}_knee", 6.0, SHORTS, [(0.75, SHORTS_SHADE if shade else SHORTS), (1.0, skin)])
        seg(f"{s}_knee", f"{s}_ankle", 4.6, skin, [(0.7, skin), (1.0, SOCK)])
        seg(f"{s}_ankle", f"{s}_toe", 5.0, LIME_DARK if shade else LIME)
        seg(f"{s}_shoulder", f"{s}_elbow", 4.4, SHIRT, [(0.55, SHIRT_SHADE if shade else SHIRT), (1.0, skin)])
        seg(f"{s}_elbow", f"{s}_wrist", 3.9, skin)

    def torso(o: bool):
        quad = [c["l_shoulder"], c["r_shoulder"], c["r_hip"], c["l_hip"]]
        w = 8.6 * S
        col = OUTLINE if o else SHIRT
        extra = 2 * S if o else 0
        _capsule(d, c["neck"], _lerp(c["l_hip"], c["r_hip"], 0.5), w + extra, col)
        d.polygon(quad, fill=col, outline=col, width=extra // 2 + 1)
        if not o:
            # 短褲腰帶區與領口螢光綠條
            _capsule(d, _lerp(c["neck"], _lerp(c["l_hip"], c["r_hip"], 0.5), 0.82),
                     _lerp(c["l_hip"], c["r_hip"], 0.5), w, SHORTS)
            for s in ("l", "r"):
                d.line([c["neck"], c[f"{s}_shoulder"]], fill=LIME, width=S)
    parts.append((pr.depth["neck"] * 0.5 + pr.depth["pelvis"] * 0.5, torso))

    def head(o: bool):
        x, y = c["head"]
        r = HEAD_R * S
        if o:
            d.ellipse([x - r - S, y - r - S, x + r + S, y + r + S], fill=OUTLINE)
            return
        d.ellipse([x - r, y - r, x + r, y + r], fill=HAIR)
        if pr.depth["face"] < pr.depth["head"] + HEAD_R * 0.3:
            fx, fy = c["face"]
            fr = r * 0.72
            d.ellipse([fx - fr, fy - fr * 0.7, fx + fr, fy + fr], fill=SKIN)
            # 瀏海蓋住臉的上緣
            d.chord([x - r, y - r, x + r, y + r * 0.35], 180, 360, fill=HAIR)
            for e in ("r_eye", "l_eye"):
                if pr.depth[e] < pr.depth["head"] + HEAD_R * 0.1:
                    ex, ey = c[e]
                    d.rectangle([ex - S * 0.6, ey, ex + S * 0.6, ey + S * 1.6], fill=OUTLINE)
    parts.append((pr.depth["head"], head))

    def racket(o: bool):
        a, b = c["racket_neck"], c["racket_tip"]
        _capsule(d, c["r_wrist"], a, (3 if o else 1.4) * S, OUTLINE if o else LIME_DARK)
        mx, my = _lerp(a, b, 0.5)
        L = math.dist(a, b) / 2 + 0.5 * S
        W = L * max(0.62, pr.racket_normal_dot) * 0.8
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        pts = []
        for k in range(24):
            t = 2 * math.pi * k / 24
            ex, ey = L * math.cos(t), W * math.sin(t)
            pts.append((mx + ex * math.cos(ang) - ey * math.sin(ang), my + ex * math.sin(ang) + ey * math.cos(ang)))
        if o:
            d.polygon(pts, fill=None, outline=OUTLINE, width=2 * S)
        else:
            d.polygon(pts, fill=None, outline=LIME, width=S)
    if with_racket:
        parts.append((pr.depth["racket_neck"] - 0.5, racket))

    parts.sort(key=lambda p: -p[0])
    for _, paint in parts:
        paint(True)
        paint(False)
    return img
