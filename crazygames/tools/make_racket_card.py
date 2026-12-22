"""Turns one racket render on a flat key-colour background into a transparent card image.

Usage: python crazygames/tools/make_racket_card.py <source.png> <racket-id> [magenta|green]
The key colour defaults to magenta; pink rackets are rendered on green instead.
Output: assets/rackets/<racket-id>.webp, 256x256, transparent background.
"""
import sys
from pathlib import Path

from PIL import Image

SIZE = 256
PAD = 0.06


def key_out(img: Image.Image, key: str) -> Image.Image:
    rgba = img.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, _ = px[x, y]
            if key == "green":
                spill = g - max(r, b)
                if spill > 120:
                    px[x, y] = (0, 0, 0, 0)
                elif spill > 50:
                    px[x, y] = (r, max(r, b) + 50, b, 160)
                continue
            spill = min(r, b) - g
            if spill > 120:
                px[x, y] = (0, 0, 0, 0)
            elif spill > 50:
                cap = g + 50
                px[x, y] = (min(r, cap), g, min(b, cap), 160)
    return rgba


def main(src: Path, racket_id: str, key: str) -> None:
    keyed = key_out(Image.open(src), key)
    box = keyed.getbbox()
    if box is None:
        raise SystemExit(f"{src}: nothing left after removing the {key} background")
    item = keyed.crop(box)
    side = int(max(item.size) * (1 + PAD * 2))
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(item, ((side - item.width) // 2, (side - item.height) // 2), item)
    out = Path("assets/rackets") / f"{racket_id}.webp"
    out.parent.mkdir(parents=True, exist_ok=True)
    canvas.resize((SIZE, SIZE), Image.LANCZOS).save(out, "WEBP", quality=88, method=6)
    print(out, f"{out.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "magenta")
