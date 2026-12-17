"""產生每位球員 × 狀態 × 朝向的 Codex 提示檔與批次清單。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "prompts" / "frames"

PLAYERS = {
    "kai": {
        "label": 'the squash player "Kai"',
        "desc": "young man, short spiky black hair, warm tan skin, orange headband (#FF8A1E), teal jersey (#19B5A5) with one white diagonal stripe, white shorts, white socks, teal-and-white shoes, racket in RIGHT hand with orange frame (#FF8A1E), visible string grid, black grip",
    },
    "mira": {
        "label": 'the squash player "Mira"',
        "desc": "athletic young woman, dark brown high ponytail, light skin, violet jersey (#7B4DFF) with white collar trim and white side panels, black skort, white wristbands, white socks, violet-and-white shoes, racket in RIGHT hand with bright yellow frame (#FFD400), visible string grid, black grip",
    },
}

FACINGS = {
    "back": "seen from directly BEHIND: we see the player's back, the player faces away from the viewer toward a wall in the distance",
    "front": "seen from the FRONT: the player faces the viewer",
    "left": "pure SIDE view: the player's body and face point toward the LEFT edge of the image",
    "right": "pure SIDE view: the player's body and face point toward the RIGHT edge of the image",
}

STATES = {
    "idle": "IDLE ready-stance breathing loop: knees slightly bent, racket held up in front at chest height, subtle up-down bob and weight shift across the 8 frames, frame 8 flows back into frame 1",
    "run": "RUN cycle loop: full sprint cycle with clear contact, down, passing and up positions for each leg, arms pumping, racket carried in the right hand, frame 8 flows back into frame 1",
    "shuffle": "SHUFFLE loop: low athletic side-step / split-step footwork, feet push apart and together, racket held up ready, body stays low, frame 8 flows back into frame 1",
    "swing_fore": "FOREHAND SWING: 1 ready, 2 shoulder turn, 3 racket taken back high behind the right shoulder, 4 step in, 5 racket swinging down and forward, 6 contact point in front of the body at knee-to-waist height, 7 follow-through across the body, 8 recovering to ready",
    "swing_back": "BACKHAND SWING: 1 ready, 2 shoulders turn to the left, 3 racket taken back high over the LEFT shoulder, 4 step across with the right foot, 5 racket swinging down and out, 6 contact in front at knee-to-waist height, 7 high follow-through to the right, 8 recovering to ready",
    "lunge": "LUNGE to a low ball: 1 ready, 2 first step, 3 long stride forward, 4 deep lunge with front knee bent and back leg straight, racket reaching low near the floor, 5 hold the deep lunge with racket flick, 6 start pushing back, 7 rising, 8 back to ready",
    "dive": "DIVE for a far ball: 1 sprint, 2 launch, 3 body horizontal in the air with racket arm fully stretched, 4 still stretched, 5 sliding on the floor on the stomach, 6 pushing up with the hands, 7 kneeling and getting up, 8 standing again",
    "serve": "SERVE: 1 standing with one foot in the service box, 2 left hand holds the ball up, 3 small ball toss, 4 racket taken back high, 5 racket swinging forward overhead, 6 contact above shoulder height, 7 follow-through, 8 stepping out to ready",
    "celebrate": "CELEBRATE loop: 1 fist clench, 2 crouch, 3 jump with racket raised high, 4 top of the jump shouting with joy, 5 landing, 6 fist pump, 7 racket pointed at the sky, 8 settle, frame 8 flows back into frame 1",
    "dejected": "DEJECTED loop: head down, shoulders slumped, racket hanging low from the right hand; across frames: sigh with shoulders rising and dropping, hand wipes forehead, shake of the head, small step, frame 8 flows back into frame 1",
}

TEMPLATE = """Image: 2D game sprite sheet of {label} from the browser game "Rebound Duel" (迴牆對決). Landscape 1536x1024.
Use the attached reference image for the exact character design: same face, hair, outfit, colors, proportions, racket and art style (stylized cel-shaded, bold dark-navy outlines #1B2238, two-tone shading). Character: {desc}.
Animation: {state_desc}.
View: {facing_desc}. Every frame uses this same view.
Layout: 8 animation frames in a grid of 2 rows x 4 columns, reading order left to right then top to bottom (frame 1 top-left, frame 8 bottom-right). Each cell is 384x512 px. The full character AND the whole racket stay completely inside its own cell with margin; nothing touches or crosses into a neighbouring cell. Same character scale in every frame: standing height about 400 px. Feet rest on the same baseline near the bottom of each row. The racket is clearly visible in every frame.
Background: solid flat pure green #00FF00 everywhere. No floor, no shadows, no ball trail effects, no text, no numbers, no labels, no grid lines, no borders.
"""


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = []
    for pid, p in PLAYERS.items():
        for sid, sdesc in STATES.items():
            for fid, fdesc in FACINGS.items():
                name = f"{pid}-{sid}-{fid}"
                (OUT / f"{name}.txt").write_text(
                    TEMPLATE.format(label=p["label"], desc=p["desc"], state_desc=sdesc, facing_desc=fdesc),
                    encoding="utf-8",
                )
                jobs.append(f"{name} art-src/prompts/frames/{name}.txt art-src/raw/concept-{pid}.png")
    (ROOT / "prompts" / "jobs.txt").write_text("\n".join(jobs) + "\n", encoding="utf-8")
    print(len(jobs), "jobs")


if __name__ == "__main__":
    main()
