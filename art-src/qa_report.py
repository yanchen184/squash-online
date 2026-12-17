"""由 art-src/logs/qa-metrics.json 與人工檢查紀錄產生 docs/art-qa.md。

用法：python art-src/qa_report.py
判定：
- 高度變化：同一列 8 幀身高最大/最小比，揮拍、撲救、蹲低等動作本來就會變，只列出數值
- 色彩漂移：每幀色相直方圖與該列平均的 L1 距離，最大值 > 0.35 標為需複查
- 裁切：幀的外框碰到格子邊界
- 缺幀：該格沒有找到人物
"""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
METRICS = ROOT / "art-src" / "logs" / "qa-metrics.json"
NOTES = ROOT / "art-src" / "qa-notes.json"
OUT = ROOT / "docs" / "art-qa.md"
DRIFT_LIMIT = 0.35


def drift(colors: list[list[float]]) -> float:
    if not colors:
        return 0.0
    mean = [sum(c[i] for c in colors) / len(colors) for i in range(len(colors[0]))]
    return max(sum(abs(a - b) for a, b in zip(c, mean)) for c in colors)


def row(name: str, info: dict) -> tuple[str, bool]:
    heights = info["heights"] or [0]
    ratio = max(heights) / max(1, min(heights))
    d = drift(info["colors"])
    problems = []
    if info["clipped"]:
        problems.append(f"裁切 {info['clipped']}")
    if info["empty"]:
        problems.append(f"缺幀 {info['empty']}")
    if d > DRIFT_LIMIT:
        problems.append("色彩漂移")
    ok = not problems
    verdict = "✅" if ok else "❌ " + "、".join(problems)
    return f"| {name} | {len(info['heights'])} | {min(heights)}–{max(heights)} ({ratio:.2f}) | {d:.3f} | {verdict} |", ok


def main() -> int:
    metrics = json.loads(METRICS.read_text(encoding="utf-8"))
    notes = json.loads(NOTES.read_text(encoding="utf-8")) if NOTES.exists() else {}
    lines = [
        "# 美術素材逐幀檢查",
        "",
        "由 `python art-src/qa_report.py` 產生。量測來自 `art-src/process_players.py` 去背切格時的每幀統計；"
        "人工檢查是把每張 sheet 疊在灰底上（`python art-src/qa_preview.py <球員> <狀態>`）逐格看過。",
        "",
        "## 自動量測（每個原圖 = 一個朝向列的 8 幀）",
        "",
        f"色彩漂移 = 每幀色相直方圖與整列平均的最大 L1 距離，> {DRIFT_LIMIT} 判為不一致。left 列由 right 原圖鏡像，與 right 共用量測。",
        "",
        "| 原圖 | 幀數 | 身高 px（最大/最小） | 色彩漂移 | 結果 |",
        "|------|------|------|------|------|",
    ]
    passed = 0
    for name in sorted(metrics):
        text, ok = row(name, metrics[name])
        lines.append(text)
        passed += ok
    lines += ["", f"自動量測：{passed}/{len(metrics)} 通過。", "", "## 人工逐格檢查", ""]
    lines += ["| sheet | 角色一致（臉、髮、球衣） | 球拍可見 | 動作連貫 | 備註 |", "|------|------|------|------|------|"]
    for name in sorted(notes):
        n = notes[name]
        lines.append(f"| {name} | {n['identity']} | {n['racket']} | {n['motion']} | {n.get('note', '')} |")
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}: {passed}/{len(metrics)} auto pass, {len(notes)} manual notes")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
