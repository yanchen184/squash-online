# 後續步驟（尚未實作）

## Purpose

記錄設計上要做、但不在第 1 步（規格＋物理規則引擎＋灰盒）範圍內的功能。這些需求目前都尚未實作，交由後續 worker；線上 1v1 與大廳登入見 online-play 規格。

## Requirements

### Requirement: 教學（後續步驟，尚未實作）

遊戲 SHALL 提供 30 秒內可完成的三段教學：移動到目標點、回擊發球機的球、用方向打出 drive 以外的球路。

#### Scenario: 完成教學

- **WHEN** 玩家依序完成三段
- **THEN** 顯示完成畫面並可回主選單

### Requirement: 正式美術（後續步驟，尚未實作）

遊戲 SHALL 有低多邊形原創美術、至少兩套原創配色、可換顏色的幾何球員，並依 animation-states 規格的十個狀態名稱做動畫。

#### Scenario: 切換配色

- **WHEN** 玩家在設定切換配色
- **THEN** 球場顏色立即改變，重新整理後保留

### Requirement: AI 難度選擇（後續步驟，尚未實作）

對戰電腦 SHALL 可在主選單選 easy、normal、hard 三種難度，並可選一局或三局兩勝。

#### Scenario: 選難度

- **WHEN** 玩家選 hard 開始對戰
- **THEN** 使用 hard 難度參數的 AI
