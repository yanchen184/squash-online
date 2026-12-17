"""把 docs/characters/images/*-raw.png 加上中文標題、說明與色票，輸出 *-sheet.webp 與 lineup.webp。
用法：python art-src/annotate_characters.py"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

IMG = Path(__file__).resolve().parent.parent / "docs" / "characters" / "images"
FONT_BOLD = "C:/Windows/Fonts/msjhbd.ttc"
FONT = "C:/Windows/Fonts/msjh.ttc"
NAVY = (27, 34, 56)
BG = (238, 240, 245)

CHARACTERS = [
    {"id": "baobo", "name": "包柏", "style": "速度型", "move": "魚躍撲救",
     "palette": [("外套", "#B9BEC7"), ("螢光綠", "#B6F23A"), ("短褲", "#2E323A"), ("頭髮", "#16171B"), ("膚色", "#F3C99B"), ("鏡框", "#B8955A")]},
    {"id": "dada", "name": "達達", "style": "全能型", "move": "標準正拍",
     "palette": [("T 恤", "#F7F7F2"), ("陽光黃", "#F5C21B"), ("短褲", "#3A3F47"), ("錶帶", "#D4E83A"), ("頭髮", "#16171B"), ("膚色", "#F3C99B")]},
    {"id": "jimmy", "name": "吉米", "style": "控球型", "move": "輕巧放小球",
     "palette": [("長袖", "#24427A"), ("天青", "#3FC4E8"), ("脖圍", "#3A5FB0"), ("短褲", "#1E2026"), ("頭髮", "#16171B"), ("膚色", "#F3C99B")]},
    {"id": "xiaobai", "name": "小白", "style": "力量型", "move": "大引拍殺球",
     "palette": [("Polo", "#17181C"), ("橘", "#FF7A1A"), ("球拍", "#FF5A1F"), ("短褲", "#202227"), ("頭髮", "#16171B"), ("膚色", "#F3C99B")]},
]


def hex_rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))


def annotate_sheet(c):
    raw = Image.open(IMG / f"{c['id']}-sheet-raw.png").convert("RGB")
    head, foot = 110, 150
    out = Image.new("RGB", (raw.width, raw.height + head + foot), BG)
    out.paste(raw, (0, head))
    d = ImageDraw.Draw(out)
    d.rectangle([0, 0, raw.width, head], fill=NAVY)
    d.text((40, 22), c["name"], font=ImageFont.truetype(FONT_BOLD, 54), fill=(255, 255, 255))
    d.text((210, 40), f"{c['style']}｜迴牆對決 角色設定圖", font=ImageFont.truetype(FONT, 32), fill=hex_rgb(c["palette"][1][1]))
    small = ImageFont.truetype(FONT, 24)
    y0 = head + raw.height + 16
    d.text((40, y0), f"上排：前／後／左側／右側四視圖　下排：專注、得分慶祝、失分沮喪、喘　招牌動作：{c['move']}", font=small, fill=NAVY)
    x = 40
    for label, hx in c["palette"]:
        d.ellipse([x, y0 + 50, x + 56, y0 + 106], fill=hex_rgb(hx), outline=NAVY, width=3)
        d.text((x + 68, y0 + 52), label, font=small, fill=NAVY)
        d.text((x + 68, y0 + 80), hx, font=small, fill=(90, 96, 112))
        x += 245
    out.save(IMG / f"{c['id']}-sheet.webp", quality=90, method=6)


def annotate_lineup():
    raw = Image.open(IMG / "lineup-raw.png").convert("RGB")
    foot = 130
    out = Image.new("RGB", (raw.width, raw.height + foot), (20, 26, 46))
    out.paste(raw, (0, 0))
    d = ImageDraw.Draw(out)
    col = raw.width / 4
    big, small = ImageFont.truetype(FONT_BOLD, 46), ImageFont.truetype(FONT, 28)
    for i, c in enumerate(CHARACTERS):
        cx = col * i + col / 2
        d.text((cx, raw.height + 40), c["name"], font=big, fill=(255, 255, 255), anchor="mm")
        d.text((cx, raw.height + 92), c["style"], font=small, fill=hex_rgb(c["palette"][1][1]), anchor="mm")
    out.save(IMG / "lineup.webp", quality=90, method=6)


if __name__ == "__main__":
    for c in CHARACTERS:
        annotate_sheet(c)
    annotate_lineup()
    print("ok")
