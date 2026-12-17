# 後續步驟（尚未實作）

## Purpose

記錄設計上要做、但尚未實作的功能。教學、難度選擇已在第 3 步完成（見 tutorial、menu-flow 規格）；正式美術由另一個 worker 在獨立分支進行，尚未合入 main，畫面仍為灰盒。

## Requirements

### Requirement: 正式美術（後續步驟，尚未實作）

遊戲 SHALL 有低多邊形原創美術、至少兩套原創配色、可換顏色的幾何球員，並依 animation-states 規格的十個狀態名稱做動畫。

#### Scenario: 切換配色

- **WHEN** 玩家在設定切換配色
- **THEN** 球場顏色立即改變，重新整理後保留
