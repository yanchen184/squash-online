#!/usr/bin/env bash
# 用 Codex image_gen 生一張圖，複製到 tmp/dada/raw/<name>.png。
# 用法：scripts/art/dada/gen.sh <name> [參考圖...]   prompt 讀 scripts/art/dada/prompts/<name>.txt
set -u
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
NAME="$1"; shift
PROMPT_FILE="$ROOT/scripts/art/dada/prompts/$NAME.txt"
OUT="$ROOT/tmp/dada/raw/$NAME.png"
LOG="$ROOT/tmp/dada/logs/$NAME.jsonl"
STOP="$ROOT/tmp/dada/STOP"
if [ -f "$STOP" ]; then echo "SKIP $NAME（額度已用完）"; exit 1; fi
mkdir -p "$(dirname "$OUT")" "$(dirname "$LOG")"
IMG_ARGS=()
for ref in "$@"; do IMG_ARGS+=(-i "$ref"); done
{
  echo "Use your built-in image generation tool (image_gen) to create exactly one image. Do not write code, do not draw with scripts, do not edit any files. If image generation is unavailable, reply 'image_gen unavailable' and stop."
  echo
  cat "$PROMPT_FILE"
} | codex exec --json --skip-git-repo-check --sandbox workspace-write -C "$ROOT" "${IMG_ARGS[@]}" - > "$LOG" 2>&1
THREAD=$(grep -o '"thread_id":"[^"]*"' "$LOG" | head -1 | cut -d'"' -f4)
DIR="$HOME/.codex/generated_images/$THREAD"
SRC=$(ls -t "$DIR"/*.png 2>/dev/null | head -1)
if [ -z "$THREAD" ] || [ -z "$SRC" ]; then
  if grep -q "usage_limit_reached\|hit your usage limit" "$LOG"; then
    date > "$STOP"; echo "LIMIT $NAME：Codex 額度用完，後續工作跳過"; exit 1
  fi
  echo "FAIL $NAME thread=$THREAD (no image)"; tail -3 "$LOG"; exit 1
fi
cp "$SRC" "$OUT"
echo "OK $NAME $OUT"
