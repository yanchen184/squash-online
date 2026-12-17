# 電腦對手

## Purpose

對戰電腦的 AI 只能讀取「場上看得到的資訊」，每 tick 輸出與玩家相同的按鍵位元，不直接改模擬狀態。提供 easy、normal、hard 三種難度，另有一組「人類代理」參數用來無頭模擬真人玩家。實作在 `src/sim/ai.ts`，指標腳本在 `scripts/selfplay.ts`。

## Requirements

### Requirement: 只讀看得到的資訊

AI SHALL 只透過 `viewFor()` 取得球的位置、速度與旋轉、雙方位置、最後擊球者、落地次數與發球方；不得讀取亂數狀態、對手輸入或未來狀態。

#### Scenario: AI 輸入

- **WHEN** AI 決定這個 tick 的按鍵
- **THEN** 它只收到 `CourtView`，輸出為與玩家相同格式的按鍵位元

### Requirement: 三種難度參數

`AI_PROFILES` SHALL 以五個參數定義難度：反應延遲（tick）、站位誤差（m）、移動執行率、揮拍時機誤差（tick）、戰術比例（依對手站位選球路的機率）。數值如下，越難反應越快、誤差越小、戰術越多：

| 難度 | reaction | noise | duty | timingErr | tactics |
|---|---|---|---|---|---|
| easy | 16 | 0.4 | 0.68 | 6 | 0.2 |
| normal | 12 | 0.25 | 0.78 | 4.2 | 0.55 |
| hard | 8 | 0.14 | 0.86 | 3.2 | 0.85 |
| 人類代理 `HUMAN_PROXY` | 14 | 0.3 | 0.8 | 4.6 | 0.3 |

擊完球後 AI SHALL 讓開到離擊球點至少 1.8 m（`CLEAR_RADIUS`）的位置再回 T 點，減少 let。

#### Scenario: 難度單調

- **WHEN** 比較 easy、normal、hard 的參數
- **THEN** reaction、noise、timingErr 遞減，duty、tactics 遞增（`tests/selfplay-report.test.ts`）

### Requirement: 人類代理對戰指標

`npm run selfplay` SHALL 讓人類代理對每個難度各跑 300 回合，輸出平均拍數、最長回合、雙方得分、AI 得分率、失誤收尾比例與 let／stroke／no let 次數。normal 的平均拍數 SHALL 落在 5 到 10 之間；AI 得分率 SHALL 隨難度遞增。

#### Scenario: 跑 300 回合

- **WHEN** 人類代理對 normal 跑 300 回合
- **THEN** 平均拍數在 5 到 10 之間（實測 5.70），且 easy、normal、hard 的 AI 得分率依序遞增（實測 37.3%、51.0%、58.3%）
