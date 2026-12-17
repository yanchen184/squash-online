#!/usr/bin/env bash
# 用法：scripts/art/jimmy/gen.sh <state> <facing>
# 以 codex exec 生一張 2x4 幀圖，落地到 tmp/jimmy-raw/jimmy-<state>-<facing>.png（tmp/ 不進 git）
set -u
cd "$(dirname "$0")/../../.."
name="jimmy-$1-$2"
prompt_file="scripts/art/jimmy/prompts/${name}.txt"
ref="docs/characters/images/jimmy-sheet-raw.png"
mkdir -p tmp/jimmy-raw tmp/jimmy-logs
out="tmp/jimmy-raw/${name}.png"
log="tmp/jimmy-logs/${name}.log"
rm -f "$out"
prompt="Use your built-in image generation tool to create exactly ONE image, then copy the resulting PNG file to ${out} (relative to the current directory). Do not write code and do not create or modify any other file.

$(cat "$prompt_file")"
codex exec --skip-git-repo-check -s workspace-write --color never "--image=$ref" "$prompt" > "$log" 2>&1 < /dev/null
if [ ! -f "$out" ]; then
  sid=$(grep -o 'session id: [0-9a-f-]*' "$log" | head -1 | cut -d' ' -f3)
  src=$(ls -t "$HOME/.codex/generated_images/$sid"/*.png 2>/dev/null | head -1)
  [ -n "$src" ] && cp "$src" "$out"
fi
if [ -f "$out" ]; then echo "OK $name"; else echo "FAIL $name"; fi
