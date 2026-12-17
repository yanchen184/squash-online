"""產生吉米像素風動作幀的 Codex 生圖 prompt。

用法：python scripts/art/jimmy/make_prompts.py
輸出：scripts/art/jimmy/prompts/jimmy-<state>-<facing>.txt
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "prompts"

CHARACTER = (
    "Character \"Jimmy\" (control-style squash player): slim young East Asian man, round face with full cheeks, "
    "straight short black hair (#16171B) with a flat fringe on the forehead and a rounded helmet-like outline, no spikes. "
    "Dark navy long-sleeve sports top (#24427A) with one thin sky-cyan line (#3FC4E8) across the chest and down each sleeve, "
    "a blue neck gaiter with small light dots (#3A5FB0) around the neck, black shorts (#1E2026), white socks, "
    "navy shoes with cyan accents, light skin (#F3C99B). Squash racket in the RIGHT hand: sky-cyan frame (#3FC4E8), black grip. "
    "No helmet, no gloves, no bicycle."
)

STYLE = (
    "Art style: crisp retro PIXEL ART game sprite, like a 16-bit fighting game. The character is drawn as low-resolution pixel art "
    "about 72 art-pixels tall, each art pixel shown as one crisp square block of the same size, no anti-aliasing, no blur, no gradients, "
    "flat colour clusters with 2-3 shades per material, light from the upper left, a 1-pixel dark outline (#1B1626) around the whole figure. "
    "Head-to-body ratio about 1:4.5 (chibi-ish but not super-deformed). Use the attached reference only for the character design "
    "(face, hair, outfit, colours); redraw it as pixel art."
)

VIEWS = {
    "back": "View: seen from BEHIND with a slight three-quarter turn: we see the player's back and the back of the head, the player faces away from the viewer toward the front wall. Every frame uses this same view.",
    "front": "View: FRONT view: the player faces the viewer. Every frame uses this same view.",
    "right": "View: pure SIDE view: the player's body and face point toward the RIGHT edge of the image. Every frame uses this same view.",
}

ANIMS = {
    "idle": "IDLE ready-stance breathing loop: knees slightly bent, racket held up in front at chest height, calm and precise, very subtle up-down bob across the 8 frames, frame 8 flows back into frame 1.",
    "run": "RUN cycle loop: 8-frame sprint cycle with arms pumping, racket held in the right hand, clear alternating legs (contact, down, pass, up for each leg), frame 8 flows back into frame 1.",
    "shuffle": "SHUFFLE side-step loop: low athletic stance, small quick side steps, feet never cross, racket held ready in front, frame 8 flows back into frame 1.",
    "swing_fore": "FOREHAND SWING, compact and precise (small backswing, short tidy follow-through): 1 ready, 2 shoulder turn, 3 racket taken back to shoulder height on the right side, 4 step in, 5 racket swinging forward, 6 contact point in front of the body at knee-to-waist height, 7 short follow-through, 8 recovering to ready.",
    "swing_back": "BACKHAND SWING, compact and precise (small backswing, short tidy follow-through): 1 ready, 2 turn shoulders to the left, 3 racket taken back across the body to the left shoulder, 4 step in with the right foot, 5 racket swinging forward, 6 contact point in front of the body at knee height, 7 short follow-through, 8 recovering to ready.",
    "lunge": "LUNGE to reach a low ball: 1 ready, 2 big step forward with the right leg, 3-4 deep lunge with front knee bent and back leg extended, racket reaching low and forward with an open face, 5 gentle wrist push (soft drop shot), 6 hold, 7 pushing back up, 8 back to ready.",
    "dive": "DIVE to save a ball: 1 crouch, 2 launching forward, 3 body stretched horizontally in the air with racket arm reaching forward, 4 landing on the chest and arm, 5 sliding on the floor, 6 pushing up on hands, 7 kneeling up, 8 standing back to ready.",
    "serve": "SERVE: 1 standing with the ball in the left hand, 2 tossing the ball up, 3 racket taken back high, 4-5 swinging forward, 6 contact at shoulder height, 7 follow-through, 8 back to ready.",
    "celebrate": "CELEBRATE loop: happy, fist pump with the left hand while holding the racket up in the right hand, little hop, big smile, frame 8 flows back into frame 1.",
    "dejected": "DEJECTED loop: shoulders slumped, head down, racket hanging low, small sigh breathing motion, frame 8 flows back into frame 1.",
}

LAYOUT = (
    "Layout: 8 animation frames in a grid of 2 rows x 4 columns, reading order left to right then top to bottom "
    "(frame 1 top-left, frame 8 bottom-right). Each cell is 384x512 px. The full character AND the whole racket stay completely "
    "inside its own cell with margin; nothing touches or crosses into a neighbouring cell. Same character scale in every frame: "
    "standing height about 400 px. Feet rest on the same baseline near the bottom of each row. The racket is clearly visible in every frame."
)
BACKGROUND = "Background: solid flat pure green #00FF00 everywhere. No floor, no shadows, no motion lines, no text, no numbers, no labels, no grid lines, no borders."


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for state, anim in ANIMS.items():
        for facing, view in VIEWS.items():
            text = "\n".join([
                "Image: 2D pixel-art game sprite sheet for a squash game. Landscape 1536x1024.",
                CHARACTER, STYLE, f"Animation: {anim}", view, LAYOUT, BACKGROUND,
            ])
            (OUT / f"jimmy-{state}-{facing}.txt").write_text(text + "\n", encoding="utf-8")
    print(f"{len(ANIMS) * len(VIEWS)} prompts -> {OUT}")


if __name__ == "__main__":
    main()
