#!/usr/bin/env bash
# 平行跑 jobs.txt 裡還沒有原圖的工作。用法：scripts/art/dada/run_jobs.sh [平行數]
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
P="${1:-4}"
REFS="$ROOT/tmp/dada/raw/model.png $ROOT/docs/characters/images/dada-sheet-raw.png"
grep -v '^$' "$HERE/jobs.txt" | while read -r name; do
  [ -f "$ROOT/tmp/dada/raw/$name.png" ] || echo "$name"
done | xargs -P "$P" -I{} bash "$HERE/gen.sh" {} $REFS
