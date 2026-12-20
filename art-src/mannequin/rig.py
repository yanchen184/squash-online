"""人偶骨架：3D 關節姿勢 → 四個朝向的正交投影。

座標（角色自身）：x 往前、y 往上、z 往角色右手邊。單位是成品像素（1 格 = 88×80）。
每格姿勢都把頭部平移到 x=z=0，所以投影後頭部水平位置固定；腳底由 compose 對齊。
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

# 身體比例（成品像素）
HEAD_R = 8.8
NECK = 1.8
TORSO = 15.5
SHOULDER_HALF = 5.6
HIP_HALF = 3.4
THIGH = 13.5
SHIN = 13.5
FOOT = 4.8
UPPER_ARM = 9.5
FOREARM = 8.5
RACKET_HANDLE = 7.0
RACKET_HEAD = 12.0

CAMERA_TILT_DEG = 22.0

FACINGS = ("back", "front", "right", "left")
# 攝影機水平視線方向（角色座標），由此得出畫面右方 = 視線 × 上
CAMERA_FORWARD = {
    "right": np.array([0.0, 0.0, -1.0]),
    "left": np.array([0.0, 0.0, 1.0]),
    "front": np.array([-1.0, 0.0, 0.0]),
    "back": np.array([1.0, 0.0, 0.0]),
}
UP = np.array([0.0, 1.0, 0.0])


@dataclass
class Limb:
    """一側四肢的角度（度）。hip/shoulder：與垂直向下的夾角，正值往前。

    knee：小腿相對大腿往後彎的角度。elbow：前臂相對上臂往前彎的角度。
    spread：手臂往外張的角度（z 方向）。
    """

    hip: float = 0.0
    knee: float = 0.0
    shoulder: float = 0.0
    elbow: float = 0.0
    spread: float = 8.0
    foot: float = 0.0


@dataclass
class Pose:
    pitch: float = 0.0  # 軀幹往前傾（度）
    head_pitch: float = 0.0
    right: Limb = field(default_factory=Limb)
    left: Limb = field(default_factory=Limb)
    racket: float = 0.0  # 拍面相對前臂再轉的角度（度，正值往前上）
    lift: float = 0.0  # 骨盆額外抬高（成品像素）
    lead: float = 0.0  # 頭部在畫面上往面向方向偏離錨點的距離（成品像素）


def _dir(angle_deg: float, spread_deg: float = 0.0, side: float = 1.0) -> np.ndarray:
    """垂直向下為 0°、往前為正的單位向量，spread 往 side 那側張開。"""
    a = math.radians(angle_deg)
    s = math.radians(spread_deg)
    v = np.array([math.sin(a) * math.cos(s), -math.cos(a) * math.cos(s), side * math.sin(s)])
    return v / np.linalg.norm(v)


def joints(p: Pose) -> dict[str, np.ndarray]:
    """回傳 3D 關節座標，頭心在 (0, y, 0)。"""
    j: dict[str, np.ndarray] = {}
    pelvis = np.array([0.0, THIGH + SHIN + p.lift, 0.0])
    pitch = math.radians(p.pitch)
    spine = np.array([math.sin(pitch), math.cos(pitch), 0.0])
    neck = pelvis + spine * TORSO
    hp = math.radians(p.pitch + p.head_pitch)
    head = neck + np.array([math.sin(hp), math.cos(hp), 0.0]) * (NECK + HEAD_R)
    j["pelvis"], j["neck"], j["head"] = pelvis, neck, head
    for side_name, limb, side in (("r", p.right, 1.0), ("l", p.left, -1.0)):
        hip = pelvis + np.array([0.0, 0.0, side * HIP_HALF])
        knee = hip + _dir(limb.hip) * THIGH
        ankle = knee + _dir(limb.hip - limb.knee) * SHIN
        toe = ankle + _dir(limb.hip - limb.knee + 90 + limb.foot) * FOOT
        shoulder = neck + np.array([0.0, -1.2, side * SHOULDER_HALF])
        elbow = shoulder + _dir(limb.shoulder, limb.spread, side) * UPPER_ARM
        wrist = elbow + _dir(limb.shoulder + limb.elbow, limb.spread, side) * FOREARM
        j.update({f"{side_name}_hip": hip, f"{side_name}_knee": knee, f"{side_name}_ankle": ankle,
                  f"{side_name}_toe": toe, f"{side_name}_shoulder": shoulder,
                  f"{side_name}_elbow": elbow, f"{side_name}_wrist": wrist})
    # 球拍握在右手，沿前臂方向再轉 racket 度
    fore = j["r_wrist"] - j["r_elbow"]
    fore /= np.linalg.norm(fore)
    ang = math.radians(p.racket)
    perp = np.cross(fore, np.array([0.0, 0.0, 1.0]))
    if np.linalg.norm(perp) < 1e-6:
        perp = np.array([1.0, 0.0, 0.0])
    perp /= np.linalg.norm(perp)
    rdir = fore * math.cos(ang) - perp * math.sin(ang)
    j["racket_neck"] = j["r_wrist"] + rdir * RACKET_HANDLE
    j["racket_tip"] = j["racket_neck"] + rdir * RACKET_HEAD
    # 頭部水平位置歸零
    shift = np.array([head[0], 0.0, head[2]])
    return {k: v - shift for k, v in j.items()}


@dataclass
class Projected:
    xy: dict[str, tuple[float, float]]  # 畫面座標（往右、往下為正）
    depth: dict[str, float]  # 越大越遠
    racket_normal_dot: float  # 拍面法線與視線的夾角餘弦（決定拍面畫成橢圓多扁）


def project(j: dict[str, np.ndarray], facing: str) -> Projected:
    fh = CAMERA_FORWARD[facing]
    right = np.cross(fh, UP)
    t = math.radians(CAMERA_TILT_DEG)
    f = fh * math.cos(t) - UP * math.sin(t)
    u = UP * math.cos(t) + fh * math.sin(t)
    xy = {k: (float(v @ right), float(-(v @ u))) for k, v in j.items()}
    depth = {k: float(v @ f) for k, v in j.items()}
    rdir = j["racket_tip"] - j["racket_neck"]
    normal = np.cross(rdir, np.array([0.0, 0.0, 1.0]))
    n = np.linalg.norm(normal)
    dot = abs(float((normal / n) @ f)) if n > 1e-6 else 0.0
    return Projected(xy, depth, dot)
