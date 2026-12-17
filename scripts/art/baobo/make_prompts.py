"""Writes one Codex image prompt per state and facing: scripts/art/baobo/prompts/<state>-<facing>.txt.

Each image is one 4x2 grid of 8 animation frames on a flat magenta background.
Usage: python scripts/art/baobo/make_prompts.py
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "prompts"

LOOK = (
    "Bao-Bo, a slim, light, wiry young East Asian man (the SPEED player of a squash game): "
    "messy black short hair with a loose fringe over the forehead, thin ROUND gold wire-frame glasses he always wears, "
    "calm narrow eyes, light warm skin. Light heather-grey zip-up track jacket (#B9BEC7) zipped to mid chest, "
    "sleeves pushed to the elbows, neon-lime (#B6F23A) piping on the shoulders and zipper; dark charcoal shorts (#2E323A); "
    "white socks; lime-and-grey court shoes. He holds a squash racket in his RIGHT hand: long thin neon-lime frame, "
    "small rounded head, black grip. Match the face, hair, glasses, outfit and colours of the attached reference sheet."
)

VIEWS = {
    "right": "Strict SIDE VIEW: he faces to the RIGHT of the image in every frame (profile, nose pointing right). His right hand (racket hand) is the far-side arm.",
    "front": "FRONT VIEW: he faces the viewer in every frame (we see his face and glasses). His racket hand (his right hand) is on the LEFT side of the image.",
    "back": "BACK VIEW, slightly three-quarter: we see his back and the back of his head in every frame, he faces away from the viewer toward a wall. His racket hand (his right hand) is on the RIGHT side of the image.",
}

STATES = {
    "idle": "ready stance loop, knees bent, low athletic crouch, weight on the balls of the feet, racket held up in front at chest height. 1 neutral, 2 breathing in (chest up 1 pixel), 3 slight bounce up, 4 top of bounce, 5 coming down, 6 breathing out (body 1 pixel lower), 7 settled low, 8 neutral again. Feet stay planted in the same place in every frame.",
    "run": "fast sprint cycle with a very LONG stride, body leaning forward, racket held low in the right hand, arms pumping. 1 right foot contact far forward, 2 down (knee bent), 3 push off, airborne with legs split wide, 4 airborne passing, 5 left foot contact far forward, 6 down, 7 push off, airborne legs split wide, 8 airborne passing. Quick and light.",
    "shuffle": "short side-step / chasse footwork loop in a low crouch, racket up in front, small quick steps. 1 feet shoulder width, 2 lead foot steps out, 3 feet wide, 4 trailing foot closes in, 5 feet shoulder width, 6 lead foot steps out, 7 feet wide, 8 trailing foot closes in. Feet never cross.",
    "swing_fore": "FOREHAND drive swing with the racket on his right side. 1 ready, turning shoulders, 2 racket taken back high behind the right shoulder, 3 full backswing, knees bent, 4 starting forward swing, weight shifting, 5 racket coming down toward the ball, 6 CONTACT: arm extended, racket face meeting a ball at knee-to-waist height in front, 7 follow-through, racket swinging across and up, 8 finish, racket high over the left shoulder.",
    "swing_back": "BACKHAND drive swing: racket crosses to his LEFT side. 1 ready, turning shoulders, 2 racket taken back across the body behind the left shoulder, back partly turned, 3 full backhand backswing, 4 starting forward swing, 5 racket coming through, 6 CONTACT: arm extended out to the side, racket meeting a ball at knee-to-waist height, 7 follow-through up and out, 8 finish, racket high on the right.",
    "lunge": "deep lunge to retrieve a low ball, then recover. 1 big step out with the racket leg, 2 deep lunge, front knee bent over the toes, back leg long and straight, body very low, racket arm fully stretched toward the floor, 3 deepest point, racket nearly touching the floor, 4 holding the lunge, 5 pushing back off the front foot, 6 rising, 7 stepping back, 8 back in ready stance.",
    "dive": "full-stretch diving save. 1 low crouch launching, 2 leaping forward, body almost horizontal, racket arm stretched ahead, 3 flying flat over the floor, arm and racket fully extended, 4 landing on the chest and forearm, sliding, 5 lying flat on the floor, 6 pushing up on hands and knees, 7 getting up on one knee, 8 almost standing. Glasses stay on.",
    "serve": "squash serve. 1 standing side-on holding the ball out in the left hand, racket up, 2 tossing the ball up gently, 3 racket taken back high behind the head, 4 starting the swing, 5 racket coming forward, 6 CONTACT with the ball in front at shoulder height, 7 follow-through, 8 recovering to ready stance.",
    "celebrate": "celebration loop after winning a point, big happy grin. 1 fist pump starting, 2 left fist pumped up, racket raised in the right hand, 3 small jump, both arms up, 4 top of the jump, 5 landing, 6 fist pump again, 7 shouting with joy, 8 arms coming down.",
    "dejected": "dejected loop after losing a point, slumped shoulders, head down, racket hanging low in the right hand. 1 head bowed, 2 sigh, shoulders drop, 3 head lower, 4 free hand on the hip, 5 shaking head slightly, 6 looking down at the floor, 7 sigh again, 8 head bowed. Slow, small movements.",
}

RULES = """Art rules (follow exactly):
- Crisp retro PIXEL ART sprite sheet (16-bit era game sprite). Clear chunky pixel grid, every art pixel the same size, a standing figure is only about 72 art pixels tall. No blur, no anti-aliasing, no gradients, no dithering noise, no 3D look.
- Every figure has a 1-pixel very dark plum outline (#1B1626). Light from the upper left. Few flat colours, 2-3 shades per material. Proportions: about 4.5 heads tall (slightly chunky but not chibi).
- The background is ONE flat solid magenta (#FF00FF) everywhere. No floor, no shadows, no grid lines, no frames, no text, no numbers, no labels, no speed lines, no effects.
- The SAME character with the SAME outfit, colours and proportions in every frame. Every frame drawn at exactly the same scale; a standing pose fills about 70% of its cell height.
- Exactly 8 frames laid out in a strict grid of 4 columns and 2 rows, read left to right then top to bottom. Each frame centred in its own cell with generous empty magenta space around it, nothing ever overlaps or touches another frame (keep the racket inside its own cell). The feet of every grounded frame sit on the same baseline near the bottom of its cell.
- Every hand holding the racket grips the handle; arms connect at the shoulders; no extra limbs."""


def prompt(state: str, facing: str) -> str:
    return "\n".join([
        "Image: landscape 1536x1024 pixel-art animation sprite sheet, 8 frames of one character for a squash game.",
        "The attached image is the character design reference sheet: copy the character exactly but redraw him as pixel art.",
        "",
        "Character: " + LOOK,
        "View: " + VIEWS[facing],
        f"Animation '{state}' (frames 1-8): " + STATES[state],
        "",
        RULES,
    ]) + "\n"


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for state in STATES:
        for facing in VIEWS:
            (OUT / f"{state}-{facing}.txt").write_text(prompt(state, facing), encoding="utf-8")
    print("wrote", len(STATES) * len(VIEWS), "prompts to", OUT)


if __name__ == "__main__":
    main()
