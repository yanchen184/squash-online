"""跑步（8 格循環）與撲救（7 格）的關鍵姿勢。角度定義見 rig.Limb。"""
from __future__ import annotations

import math
from dataclasses import replace

from rig import Limb, Pose

RUN_FRAMES = 8
DIVE_FRAMES = 7


def _run_leg(q: float) -> Limb:
    """q 是這條腿的相位（弧度）；sin(q)>0 往前擺。"""
    swing = math.sin(q)
    hip = 34.0 * swing + 4.0
    # 往前收腿時膝蓋彎得多，後蹬時腿較直
    recover = max(0.0, math.sin(q + 1.1))
    knee = 18.0 + 70.0 * recover
    foot = -15.0 * (1 - recover)
    return Limb(hip=hip, knee=knee, foot=foot)


def run_pose(i: int) -> Pose:
    q = 2 * math.pi * i / RUN_FRAMES
    right_leg, left_leg = _run_leg(q), _run_leg(q + math.pi)
    # 手臂與同側腿反向擺；右手持拍，擺幅小一點、手肘彎少一點讓拍子不亂甩
    arm = math.sin(q)
    right = Limb(right_leg.hip, right_leg.knee, shoulder=-26.0 * arm + 4.0, elbow=60.0, spread=12.0, foot=right_leg.foot)
    left = Limb(left_leg.hip, left_leg.knee, shoulder=32.0 * arm + 4.0, elbow=85.0, spread=8.0, foot=left_leg.foot)
    lift = 1.2 * abs(math.cos(q)) - 0.6
    return Pose(pitch=14.0, head_pitch=-10.0, right=right, left=left, racket=-25.0, lift=lift)


# 撲救：蹲低蓄力 → 蹬地前撲 → 全身伸展騰空 → 落地前滑 → 滑行貼地 → 撐起跪姿 → 起身半蹲
_DIVE = [
    Pose(pitch=30, head_pitch=-20, lift=-6.0, racket=-10,
         right=Limb(hip=55, knee=100, shoulder=25, elbow=40, spread=14),
         left=Limb(hip=30, knee=85, shoulder=15, elbow=60, spread=10)),
    Pose(pitch=55, head_pitch=-35, lift=-5.0, racket=35,
         right=Limb(hip=20, knee=40, shoulder=95, elbow=15, spread=8),
         left=Limb(hip=-25, knee=15, shoulder=40, elbow=50, spread=12, foot=-20)),
    Pose(pitch=78, head_pitch=-50, lift=-9.0, racket=0,
         right=Limb(hip=-60, knee=15, shoulder=135, elbow=0, spread=6, foot=-30),
         left=Limb(hip=-75, knee=25, shoulder=110, elbow=30, spread=14, foot=-30)),
    Pose(pitch=86, head_pitch=-60, lift=-15.5, racket=0,
         right=Limb(hip=-82, knee=10, shoulder=130, elbow=0, spread=6, foot=-40),
         left=Limb(hip=-80, knee=35, shoulder=125, elbow=40, spread=18, foot=-40)),
    Pose(pitch=88, head_pitch=-62, lift=-16.5, racket=0,
         right=Limb(hip=-88, knee=25, shoulder=130, elbow=0, spread=6, foot=-50),
         left=Limb(hip=-86, knee=55, shoulder=95, elbow=70, spread=22, foot=-50)),
    Pose(pitch=55, head_pitch=-30, lift=-11.0, racket=70,
         right=Limb(hip=10, knee=100, shoulder=35, elbow=45, spread=10),
         left=Limb(hip=-5, knee=95, shoulder=-5, elbow=10, spread=12)),
    Pose(pitch=28, head_pitch=-15, lift=-5.0, racket=75,
         right=Limb(hip=40, knee=80, shoulder=30, elbow=45, spread=14),
         left=Limb(hip=25, knee=70, shoulder=15, elbow=55, spread=10)),
]


DIVE_LEAD = 15.0  # 趴地時身體往後延伸約 56px，頭部往前移才放得進 88px 寬的格子


def dive_pose(i: int) -> Pose:
    return replace(_DIVE[i], lead=DIVE_LEAD)


ANIMATIONS = {"run": (RUN_FRAMES, run_pose), "dive": (DIVE_FRAMES, dive_pose)}
