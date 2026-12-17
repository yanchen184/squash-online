#!/usr/bin/env bash
# 用法：scripts/art/xiaobai/run_jobs.sh [並行數]；已存在的 raw 圖會跳過
# 參考圖：像素定裝圖 $XIAOBAI_RAW/concept.png ＋ docs/characters/images/xiaobai-sheet-raw.png
cd "$(dirname "$0")/../../.."
raw="${XIAOBAI_RAW:-$TEMP/solosquash/xiaobai-raw}"
par="${1:-4}"
grep -v '^\s*$' scripts/art/xiaobai/jobs.txt | while read -r name; do
  [ -f "$raw/${name}.png" ] || echo "$name"
done | xargs -P "$par" -I{} bash scripts/art/xiaobai/gen.sh {} scripts/art/xiaobai/prompts/{}.txt "$raw/concept.png" docs/characters/images/xiaobai-sheet-raw.png
