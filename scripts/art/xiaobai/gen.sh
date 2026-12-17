#!/usr/bin/env bash
# 用法：scripts/art/xiaobai/gen.sh <輸出名> <prompt 檔> [參考圖...]
# 以 codex exec 生成一張圖，落地到 $XIAOBAI_RAW/<輸出名>.png（預設 %TEMP%/solosquash/xiaobai-raw）
set -u
cd "$(dirname "$0")/../../.."
raw="${XIAOBAI_RAW:-$TEMP/solosquash/xiaobai-raw}"
mkdir -p "$raw/logs"
name="$1"; prompt_file="$2"; shift 2
out="$raw/${name}.png"
log="$raw/logs/${name}.log"
args=()
for ref in "$@"; do [ -n "$ref" ] && args+=("--image=$ref"); done
rm -f "$out"
prompt="Use your built-in image generation tool to create exactly ONE image. Do not write code and do not create or modify any file.

$(cat "$prompt_file")"
codex exec --skip-git-repo-check -s read-only --color never "${args[@]}" "$prompt" > "$log" 2>&1 < /dev/null
sid=$(grep -o 'session id: [0-9a-f-]*' "$log" | head -1 | cut -d' ' -f3)
src=$(ls -t "$HOME/.codex/generated_images/$sid"/*.png 2>/dev/null | head -1)
[ -n "$src" ] && cp "$src" "$out"
if [ -f "$out" ]; then echo "OK $name"; else echo "FAIL $name"; fi
