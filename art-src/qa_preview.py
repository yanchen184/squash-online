"""把 assets/art/players/<pid>/<state>.webp 貼到深灰底、縮半，輸出到 art-src/logs/qa/ 供目視檢查。
用法：python art-src/qa_preview.py kai run [swing_fore ...]"""
import sys
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
pid, states = sys.argv[1], sys.argv[2:]
for state in states:
    sheet = Image.open(ROOT / "assets/art/players" / pid / f"{state}.webp").convert("RGBA")
    bg = Image.new("RGBA", sheet.size, (60, 64, 80, 255))
    bg.alpha_composite(sheet)
    out = bg.convert("RGB").resize((sheet.width // 2, sheet.height // 2))
    out.save(ROOT / "art-src/logs/qa" / f"{pid}-{state}.png")
    print("ok", pid, state)
