"""Builds the WallRally store covers as key art: in-game pixel characters over a blurred court shot.

Usage: python crazygames/tools/make_key_art.py <court-shot.png>
<court-shot.png> is a 1920x1080 frame from crazygames/wallrally/test/cover-shot.mjs (CG_SCALE=1.5).
Characters come from assets/art/players/<name>/<state>.webp (352x320 cells, 8 frames, rows back/front/left/right).
Output: crazygames/wallrally/covers/cover-{1920x1080,800x1200,800x800}.png
"""
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageFont

CELL_W, CELL_H = 352, 320
ROWS = {"back": 0, "front": 1, "left": 2, "right": 3}
FONT = Path("C:/Windows/Fonts/seguibl.ttf")
OUT = Path("crazygames/wallrally/covers")

# Per cover size: hero/rival placement as fractions of the canvas, sprite scale, impact point and title box.
LAYOUTS = {
    "1920x1080": {"size": (1920, 1080), "hero": (0.26, 0.60, 2.5), "rival": (0.82, 0.60, 1.5),
                  "title": (0.66, 0.84, 0.40)},
    "800x1200": {"size": (800, 1200), "hero": (0.40, 0.55, 1.75), "rival": (0.70, 0.20, 1.0),
                 "title": (0.50, 0.88, 0.80)},
    "800x800": {"size": (800, 800), "hero": (0.34, 0.53, 1.7), "rival": (0.80, 0.30, 0.95),
                "title": (0.50, 0.88, 0.80)},
}


def frame(name: str, state: str, facing: str, index: int) -> Image.Image:
    sheet = Image.open(Path("assets/art/players") / name / f"{state}.webp").convert("RGBA")
    row = ROWS[facing]
    cell = sheet.crop((index * CELL_W, row * CELL_H, (index + 1) * CELL_W, (row + 1) * CELL_H))
    return cell.crop(cell.getbbox())


def scaled(img: Image.Image, k: float) -> Image.Image:
    return img.resize((round(img.width * k), round(img.height * k)), Image.NEAREST)


def racket_head(img: Image.Image) -> tuple[int, int]:
    """Rightmost cluster of racket-orange pixels: the point the ball leaves from."""
    px = img.load()
    pts = [(x, y) for y in range(img.height) for x in range(img.width)
           if px[x, y][3] > 0 and px[x, y][0] > 170 and 60 < px[x, y][1] < 140 and px[x, y][2] < 70]
    pts.sort(key=lambda p: -p[0])
    head = pts[: max(1, len(pts) // 6)]
    return (sum(p[0] for p in head) // len(head), sum(p[1] for p in head) // len(head))


def background(court: Image.Image, size: tuple[int, int]) -> Image.Image:
    w, h = size
    src = court.convert("RGB").crop((240, 160, 1680, 1080))
    k = max(w / src.width, h / src.height)
    src = src.resize((math.ceil(src.width * k), math.ceil(src.height * k)), Image.LANCZOS)
    left, top = (src.width - w) // 2, (src.height - h) // 2
    bg = src.crop((left, top, left + w, top + h)).filter(ImageFilter.GaussianBlur(max(w, h) / 160))
    bg = ImageEnhance.Brightness(ImageEnhance.Color(bg).enhance(0.8)).enhance(0.8)
    tint = Image.new("RGB", size, (30, 90, 140))
    return Image.alpha_composite(Image.blend(bg, tint, 0.3).convert("RGBA"), glass_glare(size))


def glass_glare(size: tuple[int, int]) -> Image.Image:
    """Diagonal light bands that read as the glass back wall between the viewer and the court."""
    w, h = size
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for x0, band, alpha in ((0.08, 0.10, 34), (0.22, 0.03, 46), (0.62, 0.14, 26), (0.80, 0.04, 40)):
        x, bw = x0 * w, band * w
        d.polygon([(x, 0), (x + bw, 0), (x + bw - h * 0.45, h), (x - h * 0.45, h)], fill=(220, 245, 255, alpha))
    d.rectangle([0, int(h * 0.965), w, h], fill=(200, 235, 255, 40))
    return layer.filter(ImageFilter.GaussianBlur(max(w, h) / 400))


def speed_lines(size: tuple[int, int], origin: tuple[int, int], seed: int) -> Image.Image:
    rng = random.Random(seed)
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    reach = math.hypot(*size)
    for _ in range(90):
        a = rng.uniform(0, math.tau)
        r0 = rng.uniform(0.18, 0.4) * reach
        r1 = r0 + rng.uniform(0.15, 0.5) * reach
        width = rng.randint(2, max(3, size[0] // 300))
        d.line([(origin[0] + math.cos(a) * r0, origin[1] + math.sin(a) * r0),
                (origin[0] + math.cos(a) * r1, origin[1] + math.sin(a) * r1)],
               fill=(255, 255, 255, rng.randint(40, 110)), width=width)
    return layer


def impact(size: tuple[int, int], at: tuple[int, int], radius: int) -> Image.Image:
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for r, alpha, color in ((radius * 2.4, 70, (255, 170, 60)), (radius * 1.5, 140, (255, 210, 120)),
                            (radius * 0.8, 230, (255, 250, 230))):
        d.ellipse([at[0] - r, at[1] - r, at[0] + r, at[1] + r], fill=(*color, alpha))
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.35))
    spikes = ImageDraw.Draw(layer)
    for i in range(10):
        a = i * math.tau / 10 + 0.15
        tip = radius * (2.6 if i % 2 else 1.7)
        side = a + math.pi / 2
        spikes.polygon([(at[0] + math.cos(a) * tip, at[1] + math.sin(a) * tip),
                        (at[0] + math.cos(side) * radius * 0.18, at[1] + math.sin(side) * radius * 0.18),
                        (at[0] - math.cos(side) * radius * 0.18, at[1] - math.sin(side) * radius * 0.18)],
                       fill=(255, 245, 210, 220))
    return layer


def ball_trail(size: tuple[int, int], start: tuple[int, int], end: tuple[int, int], radius: int) -> Image.Image:
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    steps = 26
    for i in range(steps):
        t = i / (steps - 1)
        x = start[0] + (end[0] - start[0]) * t
        y = start[1] + (end[1] - start[1]) * t
        r = radius * (0.35 + 0.65 * t)
        d.ellipse([x - r, y - r, x + r, y + r], fill=(120, 230, 255, int(30 + 120 * t)))
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.4))
    d = ImageDraw.Draw(layer)
    d.ellipse([end[0] - radius, end[1] - radius, end[0] + radius, end[1] + radius],
              fill=(30, 30, 36, 255), outline=(250, 250, 255, 255), width=max(2, radius // 5))
    return layer


def title(img: Image.Image, center: tuple[int, int], max_w: int) -> Image.Image:
    text = "WallRally"
    size = max_w // 4
    font = ImageFont.truetype(str(FONT), size)
    draw = ImageDraw.Draw(img)
    while draw.textbbox((0, 0), text, font=font)[2] > max_w:
        size = int(size * 0.94)
        font = ImageFont.truetype(str(FONT), size)
    box = draw.textbbox((0, 0), text, font=font)
    x = center[0] - (box[2] - box[0]) // 2 - box[0]
    y = center[1] - (box[3] - box[1]) // 2 - box[1]
    shadow = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((x, y + size // 14), text, font=font, fill=(0, 0, 0, 220))
    out = Image.alpha_composite(img, shadow.filter(ImageFilter.GaussianBlur(size // 12)))
    d = ImageDraw.Draw(out)
    d.text((x, y), text, font=font, fill=(255, 255, 255, 255), stroke_width=max(3, size // 22),
           stroke_fill=(16, 32, 64, 255))
    accent = Image.new("RGBA", img.size, (0, 0, 0, 0))
    ImageDraw.Draw(accent).text((x, y), text, font=font, fill=(255, 255, 255, 255))
    grad = Image.linear_gradient("L").resize(img.size).point(lambda v: int(v * 0.35))
    warm = Image.new("RGBA", img.size, (255, 170, 60, 0))
    warm.putalpha(ImageChops.multiply(accent.getchannel("A"), grad))
    return Image.alpha_composite(out, warm)


def vignette(size: tuple[int, int]) -> Image.Image:
    w, h = size
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).ellipse([-w * 0.15, -h * 0.2, w * 1.15, h * 1.2], fill=255)
    mask = ImageChops.invert(mask.filter(ImageFilter.GaussianBlur(max(w, h) / 8)))
    layer = Image.new("RGBA", size, (4, 10, 24, 0))
    layer.putalpha(mask.point(lambda v: int(v * 0.8)))
    return layer


def cover(court: Image.Image, spec: dict) -> Image.Image:
    size = spec["size"]
    w, h = size
    img = background(court, size)

    hx, hy, hk = spec["hero"]
    hero = scaled(frame("xiaobai", "swing_fore", "right", 5), hk * h / 1080)
    hero_pos = (int(w * hx - hero.width / 2), int(h * hy - hero.height / 2))
    head = racket_head(hero)
    hit = (hero_pos[0] + head[0] + hero.width // 14, hero_pos[1] + head[1])

    rx, ry, rk = spec["rival"]
    rival = scaled(frame("dada", "dive", "left", 3), rk * h / 1080)
    rival = ImageEnhance.Brightness(rival).enhance(0.85)
    rival_pos = (int(w * rx - rival.width / 2), int(h * ry - rival.height / 2))

    ball_r = max(12, min(w, h) // 34)
    ball_end = (min(int(hit[0] + min(w, h) * 0.30), w - 3 * ball_r),
                max(int(hit[1] - min(w, h) * 0.30), 3 * ball_r))

    img = Image.alpha_composite(img, speed_lines(size, hit, seed=7))
    img.alpha_composite(rival.filter(ImageFilter.GaussianBlur(1)), rival_pos)
    img = Image.alpha_composite(img, impact(size, hit, max(18, h // 22)))
    img = Image.alpha_composite(img, ball_trail(size, hit, ball_end, ball_r))
    img.alpha_composite(hero, hero_pos)
    img = Image.alpha_composite(img, vignette(size))

    tx, ty, tw = spec["title"]
    img = title(img, (int(w * tx), int(h * ty)), int(w * tw))
    return img.convert("RGB")


def main(court_path: Path) -> None:
    court = Image.open(court_path)
    OUT.mkdir(parents=True, exist_ok=True)
    for name, spec in LAYOUTS.items():
        path = OUT / f"cover-{name}.png"
        cover(court, spec).save(path, optimize=True)
        print(path, Image.open(path).size, f"{path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
