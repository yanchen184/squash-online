"""產生達達每個狀態 × 朝向的 Codex 提示檔與批次清單（scripts/art/dada/prompts/）。"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "prompts"

DESC = (
    "East Asian man in his early 30s, medium athletic build, relaxed slight smile, slightly long face; "
    "short black hair with a smooth side-swept fringe (NOT spiky); white crew-neck sports T-shirt with one "
    "sunny-yellow horizontal stripe across the chest (no text on the shirt); dark grey shorts; white socks; "
    "white sneakers with yellow accents; black sports watch with a yellow-green strap on his LEFT wrist; "
    "squash racket in his RIGHT hand with a sunny-yellow frame, visible string grid and black grip"
)

FACINGS = {
    "back": "seen from BEHIND and slightly three-quarter: we see the player's back, he faces away from the viewer toward a wall in the distance",
    "front": "seen from the FRONT: the player faces the viewer",
    "right": "pure SIDE view: the player's body and face point toward the RIGHT edge of the image",
    "left": "pure SIDE view: the player's body and face point toward the LEFT edge of the image (the racket is still in his RIGHT hand)",
}

STATES = {
    "idle": "IDLE ready-stance breathing loop: knees slightly bent, racket held up in front at chest height, subtle up-down bob and weight shift across the 8 frames, frame 8 flows back into frame 1",
    "run": "RUN cycle loop: full sprint cycle with clear contact, down, passing and up positions for each leg, arms pumping, racket carried in the right hand, frame 8 flows back into frame 1",
    "swing_fore": "FOREHAND SWING (a steady textbook forehand): 1 ready, 2 shoulder turn, 3 racket taken back high behind the right shoulder, 4 step in with the front foot, 5 racket swinging down and forward, 6 contact point in front of the body at knee-to-waist height with a firm front-foot lunge, 7 follow-through across the body, 8 recovering to ready",
    "swing_back": "BACKHAND SWING: 1 ready, 2 shoulders turn to the left, 3 racket taken back high over the LEFT shoulder, 4 step across with the right foot, 5 racket swinging down and out, 6 contact in front at knee-to-waist height, 7 high follow-through to the right, 8 recovering to ready",
    "shuffle": "SHUFFLE loop: low athletic side-step / split-step footwork, feet push apart and together, racket held up ready, body stays low, frame 8 flows back into frame 1",
    "lunge": "LUNGE to a low ball: 1 ready, 2 first step, 3 long stride forward, 4 deep lunge with front knee bent and back leg straight, racket reaching low near the floor, 5 hold the deep lunge with racket flick, 6 start pushing back, 7 rising, 8 back to ready",
    "serve": "SERVE: 1 standing with one foot in the service box, 2 left hand holds the ball up, 3 small ball toss, 4 racket taken back high, 5 racket swinging forward overhead, 6 contact above shoulder height, 7 follow-through, 8 stepping out to ready",
    "dive": "DIVE for a far ball: 1 sprint, 2 launch, 3 body horizontal in the air with racket arm fully stretched, 4 still stretched, 5 sliding on the floor on the stomach, 6 pushing up with the hands, 7 kneeling and getting up, 8 standing again",
    "celebrate": "CELEBRATE loop: 1 fist clench, 2 crouch, 3 jump with racket raised high, 4 top of the jump shouting with joy, 5 landing, 6 fist pump, 7 racket pointed at the sky, 8 settle, frame 8 flows back into frame 1",
    "dejected": "DEJECTED loop: head down, shoulders slumped, racket hanging low from the right hand; across frames: sigh with shoulders rising and dropping, hand wipes forehead, shake of the head, small step, frame 8 flows back into frame 1",
}

TEMPLATE = """Create one pixel-art sprite sheet image (square, 3x3 grid) for an ORIGINAL squash sports game.
Use the attached reference image for the exact character design: same face, hair, outfit, colors, proportions and pixel-art style. Character "Dada": {desc}.

Art rules (follow exactly):
- Crisp pixel art with a clear chunky pixel grid, every art pixel the same size; a standing figure is about 72 art pixels tall. No blur, no anti-aliasing, no gradients, no 3D look.
- Every figure has a 1-pixel very dark purple outline (#1b1626). Light from the upper left, 2-3 shading steps per material. Limited palette of about 20 colors.
- Proportions about 4.5 heads tall (slightly chibi but not super-deformed).
- The SAME character with the SAME outfit, colors and proportions in every cell, all drawn at exactly the same scale.

View: {facing_desc}. Every cell uses this same view.

Layout: a strict grid of 3 columns x 3 rows, reading order left to right then top to bottom.
Cells 1-8 are the 8 animation frames: {state_desc}.
Cell 9 (bottom-right) is a plain reference pose: the same character standing straight and relaxed, same view, racket held at his side; it shows his full standing height at the same scale.
Each figure and its whole racket stay completely inside its own cell with margin; nothing touches or crosses into a neighbouring cell. Feet of every grounded pose rest on the same baseline near the bottom of its cell.

Background: ONE flat solid magenta color (#ff00ff) everywhere. No floor, no shadows, no ball trail or motion effects, no text, no numbers, no labels, no grid lines, no borders.
"""


JOB_ORDER = [("back", "right"), ("front",), ("left",)]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for sid, sdesc in STATES.items():
        for fid, fdesc in FACINGS.items():
            (OUT / f"{sid}-{fid}.txt").write_text(
                TEMPLATE.format(desc=DESC, state_desc=sdesc, facing_desc=fdesc), encoding="utf-8"
            )
    # 生圖順序：鏡頭在後方，back 最常用；缺 left 時遊戲會鏡像 right，所以 left 排最後
    jobs = [f"{sid}-{fid}" for group in JOB_ORDER for sid in STATES for fid in group]
    (HERE / "jobs.txt").write_text("\n".join(jobs) + "\n", encoding="utf-8")
    print(len(jobs), "jobs")


if __name__ == "__main__":
    main()
