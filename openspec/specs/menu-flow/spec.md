# 選單流程

## Purpose

單機遊戲的畫面流程：主選單 → 選角 → 選難度 → 三局兩勝 → 結算 → 再來一場或回選單，比賽中可暫停。實作在 `index.html` 與 `src/main.ts`。

## Requirements

### Requirement: 主選單

主選單 SHALL 提供「對戰 AI」「線上對戰」「發球機練習」「教學」「設定」五個入口；線上對戰見 online-play 規格。

#### Scenario: 對戰 AI

- **WHEN** 點「對戰 AI」
- **THEN** 顯示選角畫面（見 characters 規格）；按「下一步」後顯示難度選擇：簡單、普通、困難，各附一句說明，「返回」回到選角

### Requirement: 三局兩勝

選定難度後 SHALL 開始三局兩勝、每局 11 分的比賽，對手使用該難度的 AI 參數。

#### Scenario: 選普通

- **WHEN** 選「普通」
- **THEN** HUD 顯示「AI・普通」，對手使用 normal 參數

### Requirement: 暫停

比賽或練習中 SHALL 可按 Esc 或暫停鈕暫停；暫停時模擬停止推進，選單提供繼續、重新開始、回選單。視窗失去焦點時自動暫停。

#### Scenario: 暫停後比分不變

- **WHEN** 比賽中按 Esc 並等待 1.5 秒
- **THEN** 顯示暫停選單，比分不變；按「繼續」後比賽繼續

### Requirement: 再來一場

結算畫面的「再來一場」SHALL 以相同難度重新開始，比分歸零。

#### Scenario: 再來一場

- **WHEN** 在結算畫面點「再來一場」
- **THEN** 結算畫面關閉，HUD 顯示局 0–0
