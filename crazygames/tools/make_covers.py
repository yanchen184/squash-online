"""Builds the three CrazyGames cover sizes from real gameplay screenshots.

Usage: python tools/make_covers.py <hires-dir>
<hires-dir>/<slug>/<shot>.png are screenshots taken by crazygames/<slug>/test/verify.mjs
with CG_SCALE=1.5. Output: crazygames/<slug>/covers/cover-{1920x1080,800x1200,800x800}.png
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONTS = Path("C:/Windows/Fonts")
SIZES = {"1920x1080": (1920, 1080), "800x1200": (800, 1200), "800x800": (800, 800)}

# Per game: title, font, source shot and a crop box (x, y, w, h) per size, in source pixels.
GAMES = {
    "skipstone": {
        "title": "Skipstone", "font": "seguibl.ttf", "shot": "02-play",
        "crop": {"1920x1080": (0, 0, 1920, 1080), "800x1200": (600, 0, 720, 1080), "800x800": (420, 0, 1080, 1080)},
    },
    "lantern-wisp": {
        "title": "Lantern Wisp", "font": "georgiab.ttf", "shot": "02-play",
        "crop": {"1920x1080": (71, 80, 1778, 1000), "800x1200": (600, 100, 640, 960), "800x800": (480, 100, 980, 980)},
    },
    "taipei-bike": {
        "title": "Taipei Bike", "font": "seguibl.ttf", "shot": "04-racing",
        "crop": {"1920x1080": (300, 160, 1320, 742), "800x1200": (680, 160, 560, 840), "800x800": (560, 160, 800, 800)},
    },
    "j7-reborn": {
        "title": "J7 Reborn", "font": "cambriab.ttf", "shot": "04-battle",
        "crop": {"1920x1080": (300, 110, 1320, 742), "800x1200": (600, 110, 720, 1080), "800x800": (460, 110, 1000, 1000)},
    },
}


def title_band(img: Image.Image, title: str, font_file: str) -> Image.Image:
    w, h = img.size
    band_h = int(h * 0.30)
    shade = Image.new("L", (1, band_h))
    for y in range(band_h):
        shade.putpixel((0, y), int(200 * (y / band_h) ** 1.4))
    shade = shade.resize((w, band_h))
    black = Image.new("RGB", (w, band_h), (0, 0, 0))
    out = img.copy()
    out.paste(black, (0, h - band_h), shade)

    size = int(min(w * 0.11, h * 0.12))
    font = ImageFont.truetype(str(FONTS / font_file), size)
    draw = ImageDraw.Draw(out)
    box = draw.textbbox((0, 0), title, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    while tw > w * 0.88:
        size = int(size * 0.92)
        font = ImageFont.truetype(str(FONTS / font_file), size)
        box = draw.textbbox((0, 0), title, font=font)
        tw, th = box[2] - box[0], box[3] - box[1]
    x = (w - tw) // 2 - box[0]
    y = h - int(h * 0.06) - th - box[1]

    glow = Image.new("RGBA", out.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).text((x, y), title, font=font, fill=(0, 0, 0, 230))
    glow = glow.filter(ImageFilter.GaussianBlur(size // 10))
    out = Image.alpha_composite(out.convert("RGBA"), glow)
    ImageDraw.Draw(out).text((x, y), title, font=font, fill=(255, 255, 255, 255))
    return out.convert("RGB")


def main(hires: Path) -> None:
    for slug, spec in GAMES.items():
        src = Image.open(hires / slug / f"{spec['shot']}.png").convert("RGB")
        out_dir = Path("crazygames") / slug / "covers"
        out_dir.mkdir(parents=True, exist_ok=True)
        for name, size in SIZES.items():
            x, y, cw, ch = spec["crop"][name]
            frame = src.crop((x, y, x + cw, y + ch)).resize(size, Image.LANCZOS)
            path = out_dir / f"cover-{name}.png"
            title_band(frame, spec["title"], spec["font"]).save(path, optimize=True)
            print(path, Image.open(path).size, f"{path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
