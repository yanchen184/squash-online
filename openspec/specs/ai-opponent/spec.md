# 簡易電腦對手

## Purpose

第 1 步提供一個簡易 AI 讓人在灰盒畫面實打。AI 只能讀取「場上看得到的資訊」，每 tick 輸出與玩家相同的按鍵位元，不直接改模擬狀態。實作在 `src/sim/ai.ts`。難度選擇介面屬後續步驟（見 later-steps）。

## Requirements

### Requirement: 只讀看得到的資訊

AI SHALL 只透過 `viewFor()` 取得球的位置、速度與旋轉、雙方位置、最後擊球者、落地次數與發球方；不得讀取亂數狀態、對手輸入或未來狀態。

#### Scenario: AI 輸入

- **WHEN** AI 決定這個 tick 的按鍵
- **THEN** 它只收到 `CourtView`，輸出為與玩家相同格式的按鍵位元

### Requirement: 自我對戰指標

AI 對 AI 自我對戰 SHALL 可用 `npm run selfplay` 跑至少 200 回合，輸出平均擊球數、球路分布與失誤率；normal 對 normal 的平均擊球數 SHALL 落在 4 到 12 之間。

#### Scenario: 跑 200 回合

- **WHEN** 執行 normal 對 normal 自我對戰 200 回合
- **THEN** 輸出平均擊球數、各球路次數、tin、出界、兩跳次數，平均擊球數在 4 到 12 之間
