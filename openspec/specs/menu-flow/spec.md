# 選單流程

## Purpose

單機遊戲的畫面流程：主選單 → 選角 → 選難度 → 三局兩勝 → 結算 → 再來一場或回選單，比賽中可暫停。實作在 `index.html` 與 `src/main.ts`。

## Requirements

### Requirement: 主選單

主選單 SHALL 提供「對戰 AI」「線上對戰」「發球機練習」「教學」「設定」五個入口；線上對戰見 online-play 規格。

#### Scenario: 對戰 AI

- **WHEN** 點「對戰 AI」
- **THEN** 顯示選角畫面（見 characters 規格）；按「下一步」後顯示難度選擇：簡單、普通、困難，各附一句說明，「返回」回到選角

### Requirement: 對戰開場

選完難度後 SHALL 先顯示全螢幕 VS 卡：兩邊角色頭像與名字（玩家「你」、AI 為「AI・難度」），逐列比較速度、力量、準度、體力四項 1–10 分，每項一條 10 格像素條，分數由模擬表換算（`ratingsOf`，`src/game/ratings.ts`；`versusRows`，`src/ui/versus.ts`），分數較高的一邊亮起；倒數 5 秒（`VERSUS_SECONDS`，`src/main.ts`）後自動開賽，點一下畫面直接開始。線上對戰開賽也顯示同一張卡。

#### Scenario: 倒數後開賽

- **WHEN** 選完難度後不碰畫面
- **THEN** VS 卡倒數 5 秒後消失，比分顯示「你 0 : 0」（`e2e/guides.spec.ts`）

### Requirement: 三局兩勝

選定難度後 SHALL 開始三局兩勝、每局 11 分的比賽，對手使用該難度的 AI 參數。

#### Scenario: 選普通

- **WHEN** 選「普通」
- **THEN** HUD 顯示「AI・普通」，對手使用 normal 參數

### Requirement: 暫停

比賽或練習中 SHALL 可按 Esc 或暫停鈕暫停；暫停時模擬停止推進，選單提供繼續、重新開始、回選單。頁面被切到背景（`document.hidden`）時自動暫停；鍵盤操作下視窗失去焦點也自動暫停，觸控操作下只失焦不暫停。

暫停鈕 SHALL 只回應明確的按壓（`src/game/pausegate.ts`）：按下點要落在暫停鈕自己的範圍內，且當下沒有手指壓在球場上。瀏覽器把按在鈕旁邊的指腹校正到鈕上、拉弓途中第二根手指碰到鈕，都不會暫停。

#### Scenario: 暫停後比分不變

- **WHEN** 比賽中按 Esc 並等待 1.5 秒
- **THEN** 顯示暫停選單，比分不變；按「繼續」後比賽繼續

#### Scenario: 手機上拉弓與點擊不會誤觸暫停

- **WHEN** 390×844 觸控畫面上拉弓放開在暫停鈕上、拉弓中第二根手指點暫停鈕、連點前牆、點在暫停鈕外 6～15px
- **THEN** 都不出現暫停選單；直接點暫停鈕才暫停（`e2e/pause.spec.ts`）

### Requirement: 再來一場

結算畫面的「再來一場」SHALL 以相同難度重新開始，比分歸零。

#### Scenario: 再來一場

- **WHEN** 在結算畫面點「再來一場」
- **THEN** 結算畫面關閉，HUD 顯示局 0–0
