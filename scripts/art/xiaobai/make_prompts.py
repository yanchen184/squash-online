"""產生小白每個狀態 × 朝向的 Codex 提示檔與批次清單（依優先順序）。

用法：python scripts/art/xiaobai/make_prompts.py
輸出：scripts/art/xiaobai/prompts/<state>-<facing>.txt、scripts/art/xiaobai/jobs.txt
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "prompts"

DESC = (
    "STOCKY broad-shouldered muscular young East Asian man with thick arms and thick legs (widest silhouette), "
    "short black hair side-parted and neatly combed, serious focused face, light skin (#F3C99B); black sports polo (#17181C) "
    "with orange (#FF7A1A) collar edge and a small orange chest mark (no text), black shorts (#202227), black watch on the LEFT wrist, "
    "white socks, black-and-orange shoes; squash racket in the RIGHT hand: orange-red frame (#FF5A1F), black grip, small rounded head"
)

FACINGS = {
    "back": "seen from BEHIND, slightly three-quarter: we see the player's back, the player faces away from the viewer toward a wall in the distance",
    "front": "seen from the FRONT: the player faces the viewer",
    "right": "pure SIDE view: the player's body and face point toward the RIGHT edge of the image; the racket is held in his RIGHT hand",
    "left": "pure SIDE view: the player's body and face point toward the LEFT edge of the image; the racket is still held in his RIGHT hand",
}

# 力量型：引拍更大、動作更重
STATES = {
    "idle": "IDLE ready-stance breathing loop: wide heavy stance, knees bent, racket held up in front at chest height, subtle up-down bob of the shoulders across the 8 frames, frame 8 flows back into frame 1",
    "run": "RUN cycle loop: powerful heavy sprint with clear contact, down, passing and up positions for each leg, thick arms pumping, racket carried in the right hand, frame 8 flows back into frame 1",
    "swing_fore": "POWER FOREHAND SWING with a huge backswing: 1 ready, 2 big shoulder turn, 3 racket cocked very high behind the right shoulder, 4 heavy step in, 5 racket whipping down and forward, 6 contact point in front of the body at waist height, 7 big follow-through across the body, 8 recovering to ready",
    "swing_back": "POWER BACKHAND SWING with a huge backswing: 1 ready, 2 shoulders turn to the left, 3 racket cocked very high over the LEFT shoulder, 4 heavy step across with the right foot, 5 racket whipping down and out, 6 contact in front at waist height, 7 high follow-through to the right, 8 recovering to ready",
    "shuffle": "SHUFFLE loop: low athletic side-step / split-step footwork, feet push apart and together, racket held up ready, body stays low and stable, frame 8 flows back into frame 1",
    "lunge": "LUNGE to a low ball: 1 ready, 2 first step, 3 long stride forward, 4 deep solid lunge with front knee bent and back leg straight, racket reaching low near the floor, 5 hold the lunge with racket flick, 6 start pushing back, 7 rising, 8 back to ready",
    "serve": "SERVE: 1 standing ready, 2 left hand holds the ball up, 3 small ball toss, 4 racket taken back high, 5 racket swinging forward overhead, 6 contact above shoulder height, 7 follow-through, 8 stepping out to ready",
    "dive": "DIVE for a far ball: 1 sprint, 2 launch, 3 body horizontal low above the floor with racket arm fully stretched, 4 still stretched, 5 sliding on the floor on the stomach, 6 pushing up with the hands, 7 kneeling and getting up, 8 standing again",
    "celebrate": "CELEBRATE loop: 1 fist clench, 2 crouch, 3 jump with racket raised high, 4 top of the jump roaring with joy, 5 landing, 6 strong fist pump, 7 racket pointed at the sky, 8 settle, frame 8 flows back into frame 1",
    "dejected": "DEJECTED loop: head down, shoulders slumped, racket hanging low from the right hand; across frames: sigh with shoulders rising and dropping, hand wipes forehead, shake of the head, small step, frame 8 flows back into frame 1",
}

TEMPLATE = """Image: PIXEL ART sprite sheet for a retro 2D squash game. Landscape 1536x1024.
The FIRST attached image is the pixel-art model of this character: copy exactly its pixel size, palette, outline, proportions and look. The SECOND attached image is the design reference.
Pixel style: crisp low-resolution pixel art, every pixel-art pixel is a perfectly square solid block of about 5x5 screen pixels, no anti-aliasing, no gradients, no blur, no dithering noise, flat colour clusters, 1-pixel dark outline #1B1626 around the silhouette, light from the top-left, at most 20 colours.
Character "Xiao-Bai", the POWER player, about 4.5 heads tall: {desc}.
Animation: {state_desc}.
View: {facing_desc}. Every frame uses this same view.
Layout: 8 animation frames in a grid of 2 rows x 4 columns, reading order left to right then top to bottom (frame 1 top-left, frame 8 bottom-right). Each cell is 384x512 px. The full character AND the whole racket stay completely inside its own cell with margin; nothing touches or crosses into a neighbouring cell. Same character scale in every frame: standing height about 390 px. Feet rest on the same baseline near the bottom of each row. The racket is clearly visible in every frame.
Background: solid flat pure green #00FF00 everywhere. No floor, no shadows, no motion lines, no text, no numbers, no labels, no grid lines, no borders.
"""

ORDER = ["idle", "run", "swing_fore", "swing_back", "shuffle", "lunge", "serve", "dive", "celebrate", "dejected"]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = []
    for sid in ORDER:
        for fid, fdesc in FACINGS.items():
            name = f"{sid}-{fid}"
            (OUT / f"{name}.txt").write_text(
                TEMPLATE.format(desc=DESC, state_desc=STATES[sid], facing_desc=fdesc), encoding="utf-8"
            )
            jobs.append(name)
    (HERE / "jobs.txt").write_text("\n".join(jobs) + "\n", encoding="utf-8")
    print(len(jobs), "jobs")


if __name__ == "__main__":
    main()
