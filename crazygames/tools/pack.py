"""Zip a built game folder: index.html at the zip root, forward-slash paths.

Usage: python tools/pack.py <src dir> <out zip> [itch|crazygames]
"""
import sys
import zipfile
from pathlib import Path

LIMITS = {
    # platform: (max bytes, max files)
    "itch": (500 * 1024 * 1024, 1000),
    "crazygames": (250 * 1024 * 1024, 1500),
}


def pack(src: Path, out: Path, platform: str = "itch") -> None:
    max_bytes, max_files = LIMITS[platform]
    if not (src / "index.html").is_file():
        raise SystemExit(f"{src} has no index.html at its root")
    files = sorted(p for p in src.rglob("*") if p.is_file())
    if len(files) > max_files:
        raise SystemExit(f"{len(files)} files, {platform} limit is {max_files}")
    total = sum(p.stat().st_size for p in files)
    if total > max_bytes:
        raise SystemExit(f"{total} bytes, {platform} limit is {max_bytes}")
    out.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for p in files:
            z.write(p, p.relative_to(src).as_posix())
    print(f"{out}: {len(files)} files, {total / 1024 / 1024:.1f} MB unpacked, {out.stat().st_size / 1024 / 1024:.1f} MB zipped")


if __name__ == "__main__":
    pack(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else "itch")
