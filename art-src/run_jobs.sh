#!/usr/bin/env bash
# 用法：art-src/run_jobs.sh <jobs 檔> [並行數]；已存在的 raw 圖會跳過
cd "$(dirname "$0")/.."
jobs_file="$1"; par="${2:-4}"
grep -v '^\s*$' "$jobs_file" | while read -r name prompt ref; do
  [ -f "art-src/raw/${name}.png" ] || echo "$name $prompt $ref"
done | xargs -P "$par" -L 1 bash -c 'art-src/gen.sh "$0" "$1" "$2"'
