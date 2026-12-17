#!/usr/bin/env bash
# Generates one image with Codex image_gen: prompts/<name>.txt -> $BAOBO_RAW/<name>.png
# Usage: scripts/art/baobo/gen.sh <state>-<facing>
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
RAW="${BAOBO_RAW:-$ROOT/../baobo-raw}"
NAME="$1"
REF="$ROOT/docs/characters/images/baobo-sheet-raw.png"
mkdir -p "$RAW/.logs"
LOG="$RAW/.logs/$NAME.jsonl"
{
  echo "Use your built-in image generation tool (image_gen) to create exactly one image. Do not write code, do not draw with scripts, do not edit any files. If image generation is unavailable, reply 'image_gen unavailable' and stop."
  echo
  cat "$HERE/prompts/$NAME.txt"
} | codex exec --json --skip-git-repo-check --sandbox workspace-write -C "$RAW" -i "$REF" - > "$LOG" 2>&1
THREAD=$(grep -o '"thread_id":"[^"]*"' "$LOG" | head -1 | cut -d'"' -f4)
SRC=$(ls -t "$HOME/.codex/generated_images/$THREAD"/*.png 2>/dev/null | head -1)
if [ -z "$THREAD" ] || [ -z "$SRC" ]; then
  echo "FAIL $NAME thread=$THREAD"; tail -3 "$LOG"; exit 1
fi
cp "$SRC" "$RAW/$NAME.png"
echo "OK $NAME"
