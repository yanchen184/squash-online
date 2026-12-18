"""gen_motion.py 與 pixelize.py 共用的角色描述、背景色、動作 prompt 與播放參數。"""
from __future__ import annotations

import numpy as np

# 背景色要避開角色身上的顏色：包柏的球拍與鞋是萊姆綠，用洋紅底
BACKGROUNDS = {"green": (0, 255, 0), "magenta": (255, 0, 255)}

CHARACTERS = {
    "baobo": {
        "bg": "magenta",
        "text": "a slim young man with messy black hair and round glasses, grey zip jacket with lime green stripes, "
                "black shorts, white socks, lime green shoes, holding a lime green squash racket in his right hand, ",
    },
    "xiaobai": {
        "bg": "green",
        "text": "a stocky muscular man with short black hair in a black polo shirt with orange trim, black shorts, "
                "holding an orange squash racket in his right hand, ",
    },
    "jimmy": {
        "bg": "green",
        "text": "a young man with short black hair, navy blue long-sleeve top with cyan stripes on the sleeves, "
                "black shorts, white socks, blue shoes, holding a light blue squash racket in his right hand, ",
    },
    "dada": {
        "bg": "green",
        "text": "a young man with short black hair, white t-shirt with a yellow chest stripe, dark grey shorts, "
                "white socks, yellow shoes, holding a yellow squash racket in his right hand, ",
    },
}

KEEP = "the racket stays in his right hand the whole time"
ACTION = {
    "run": "he runs in place with a fast running cycle, knees lifting high, legs alternating, arms pumping, "
           "he keeps gripping the same racket in his right hand the whole time, smooth looping motion",
    "shuffle": "he does quick small side shuffle steps in place in a low ready stance, knees bent, racket up in front, "
               f"bouncing lightly on his feet, smooth looping motion, {KEEP}",
    "swing_fore": "he plays one powerful forehand squash stroke: big backswing pulling the racket back behind him, "
                  "then swings the racket fast forward across his body, follows through, and returns to ready stance, "
                  f"{KEEP}",
    "lunge": "he takes one long deep lunge step forward, front knee bent low, reaching far out with the racket low to "
             f"the floor to scoop the ball, then pushes back up to a ready stance, {KEEP}",
    "serve": "he serves the squash ball: drops the small ball from his left hand, lifts the racket up high behind his "
             f"shoulder, then swings it smoothly forward and up to hit the serve, and follows through, {KEEP}",
    "dive": "he dives forward to save the ball: throws himself low toward the floor with the racket arm stretched out, "
            f"lands on his chest and knees, then quickly pushes himself back up to standing, {KEEP}",
    "celebrate": "he celebrates winning the point: jumps with joy, pumps his left fist and raises the racket high above "
                 f"his head in triumph, big smile, energetic happy looping motion, {KEEP}",
    "dejected": "he is disappointed after losing the point: shoulders slumped, head hanging down, sighing slowly, "
                f"the racket hangs low by his side, small slow breathing motion, he stays standing on the spot and keeps "
                f"facing the same direction, {KEEP}",
}

FPS = {"idle": 8, "run": 14, "shuffle": 12, "swing_fore": 16, "swing_back": 16, "lunge": 12, "dive": 12,
       "serve": 12, "celebrate": 10, "dejected": 6}
LOOP = {"idle", "run", "shuffle", "celebrate", "dejected"}


def key_mask(rgb: np.ndarray, bg: str) -> np.ndarray:
    """回傳實心（非背景）遮罩。"""
    r, g, b = (rgb[..., i].astype(np.int32) for i in range(3))
    if bg == "magenta":
        lo = np.minimum(r, b)
        return ~((lo - g > 55) & (np.abs(r - b) < 110))
    return ~((g - np.maximum(r, b) > 45) & (g > 110))
