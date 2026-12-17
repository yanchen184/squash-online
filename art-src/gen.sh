#!/usr/bin/env bash
# 用法：art-src/gen.sh <輸出名> <prompt 檔> [參考圖...]
# 以 codex exec 生成一張圖，落地到 art-src/raw/<輸出名>.png
set -u
cd "$(dirname "$0")/.."
name="$1"; prompt_file="$2"; shift 2
out="art-src/raw/${name}.png"
log="art-src/logs/${name}.log"
args=()
for ref in "$@"; do [ -n "$ref" ] && args+=("--image=$ref"); done
rm -f "$out"
prompt="Use your built-in image generation tool to create exactly ONE image, then copy the resulting PNG file to ${out} (relative to the current directory). Do not write code and do not create or modify any other file.

$(cat "$prompt_file")"
codex exec --skip-git-repo-check -s workspace-write --color never "${args[@]}" "$prompt" > "$log" 2>&1 < /dev/null
if [ ! -f "$out" ]; then
  sid=$(grep -o 'session id: [0-9a-f-]*' "$log" | head -1 | cut -d' ' -f3)
  src=$(ls -t "$HOME/.codex/generated_images/$sid"/*.png 2>/dev/null | head -1)
  [ -n "$src" ] && cp "$src" "$out"
fi
if [ -f "$out" ]; then echo "OK $name $(python -c "from PIL import Image;print(Image.open('$out').size)")"; else echo "FAIL $name"; fi
