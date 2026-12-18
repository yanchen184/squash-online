# 電腦對手

## Purpose

對戰電腦的 AI 只能讀取「場上看得到的資訊」，每 tick 輸出與玩家相同的按鍵位元，不直接改模擬狀態。提供 easy、normal、hard 三種難度，另有一組「人類代理」參數用來無頭模擬真人玩家。實作在 `src/sim/ai.ts`，指標腳本在 `scripts/selfplay.ts`。

## Requirements

### Requirement: 只讀看得到的資訊

AI SHALL 只透過 `viewFor()` 取得球的位置、速度與旋轉、雙方位置、雙方體力與上限、自己目前的最高速、最後擊球者、落地次數與發球方；不得讀取亂數狀態、對手輸入或未來狀態。

#### Scenario: AI 輸入

- **WHEN** AI 決定這個 tick 的按鍵
- **THEN** 它只收到 `CourtView`，輸出為與玩家相同格式的按鍵位元

### Requirement: 難度參數的意義

`AI_PROFILES` SHALL 以九個參數定義難度：反應延遲 reaction（tick）、站位誤差 noise（m）、移動執行率 duty、揮拍時機誤差 timingErr（tick）、戰術比例 tactics、變化球機率 variants、預判強度 read、讓位機率 clear、打四角調動機率 corners。越難反應越快、誤差越小，其餘越高。

#### Scenario: 難度單調

- **WHEN** 比較 easy、normal、hard 的參數
- **THEN** reaction、noise、timingErr 遞減，duty、tactics 遞增（`tests/selfplay-report.test.ts`）

### Requirement: 三種難度數值

難度與人類代理 SHALL 使用下表數值：

| 難度 | reaction | noise | duty | timingErr | tactics | variants | read | clear | corners |
|---|---|---|---|---|---|---|---|---|---|
| easy | 16 | 0.4 | 0.7 | 5.5 | 0.25 | 0.05 | 0.2 | 0.25 | 0 |
| normal | 12 | 0.25 | 0.8 | 3.6 | 0.55 | 0.2 | 0.5 | 0.55 | 0.5 |
| hard | 8 | 0.14 | 0.88 | 2.2 | 0.85 | 0.55 | 0.85 | 0.85 | 0.85 |
| 人類代理 `HUMAN_PROXY` | 14 | 0.3 | 0.8 | 4.6 | 0.3 | 0.1 | 0.3 | 0.4 | 0.2 |

#### Scenario: hard 的反應

- **WHEN** hard AI 面對一顆沒有重複、沒有變化的球
- **THEN** 8 tick（133 ms）後開始移動

### Requirement: 選球路

AI SHALL 用六顆球路鍵加方向鍵出球，依序判斷（球不是鬆球時才走前兩步）：
1. 自己體力低於上限的 35%（`AI_TIRED_SHARE`）時，以 tactics 機率打往對手另一側的高球拖時間。
2. 以 corners 機率打四角調動對手：對手在 T 點後方時 70% 放對側短球、30% 反角；在 T 點前方時 60% 往對側後角抽球、40% 對側高球。
3. 以 tactics 機率走戰術：對手上一球是鬆球（`loose`）且擊球點不在後場（z ≤ 7.6 m）時，偏向殺球與短球；對手站在後場（z > 6.4 m）時偏向短球、反角、殺球；對手站在前場（z < 4.8 m）時偏向高球與往後的抽球。
4. 其餘依擊球點的區域（前場 z < 5.2、中場、後場 z > 7.6）加權隨機，六種球路都有權重。

以 variants 機率，且氣勢足夠付變化球費用時，AI SHALL 按住變化鍵：抽球與殺球用切削（高於 1.45 m 時為扣殺），短球用偽裝，高球與兩種反角用欺敵。

#### Scenario: 攻擊鬆球

- **WHEN** 對手回出鬆球、AI 在中前場擊球且走戰術
- **THEN** AI 選殺球或短球的權重合計為 6/10

### Requirement: AI 後牆球

AI 在後場擊球（z > 7.6）時 SHALL 也能打後牆球（反角鍵加後退位元，見 controls-shots 規格）：一般權重 0.6，走戰術且對手在後場時 0.8（`chooseShot`，`src/sim/ai.ts`）。

#### Scenario: 後場回後牆球

- **WHEN** AI 在後場擊球
- **THEN** 選項裡有後牆球

### Requirement: 預判重複套路

AI SHALL 記住對手最近 6 球與 6 個發球。對手這一球（或這一發）的種類在他前 3 球（或前 3 發）中所佔比例為 repeat 時，反應延遲 SHALL 為 `reaction × (1 − 0.45 × read × repeat)`；對手打偽裝或欺敵變化球時延遲 SHALL 加 9 tick，站位誤差乘 1.8。等球時 AI SHALL 依對手最近 4 球中短球（短球、殺球、兩種反角）的比例調整站位：T 點往前移 `(短球比例 − 0.4) × read × 1.4` m。

#### Scenario: 重複的發球

- **WHEN** hard AI 面對的前三發都是高吊，第四發又是高吊
- **THEN** 第四發的反應延遲為 8 × (1 − 0.45 × 0.85) ≈ 4.9 tick

### Requirement: 發球選擇

AI SHALL 用全部五種發球，基礎權重高吊 3、重發 2、切削 1.6、追身 1.4、角度 1.2；上一發的權重 SHALL 乘上 `1 − tactics × 0.8`，越難越少重複。25% 機率左偏、25% 右偏、20% 加長。

#### Scenario: hard 避免重複發球

- **WHEN** hard 剛發完高吊
- **THEN** 下一發選高吊的權重降為 3 × 0.32

### Requirement: 步法

AI 判斷走路打不到、但弓步或飛撲範圍內可以在揮拍時刻前觸及時，SHALL 先按弓步鍵或飛撲鍵再揮拍。等球時若與對手距離小於 1.44 m（`0.8 × CLEAR_RADIUS`），每 tick 以 `clear × 0.1` 的機率按讓位鍵，之後冷卻 40 tick；否則走向等球點，與對手距離小於 1.8 m（`CLEAR_RADIUS`）時改往遠離對手的方向走 1.5 m。

#### Scenario: 遠球用弓步

- **WHEN** 球的落點在 AI 走路範圍外、弓步範圍內
- **THEN** AI 先送出弓步鍵，再送出球路鍵

### Requirement: AI 對 AI 指標

`npm run selfplay` SHALL 讓同難度 AI 互打各 200 分（seed 11），並讓人類代理對每個難度各跑 300 回合，結果寫入 `tmp/ai-metrics.md`。AI 對 AI 時，每種難度 SHALL 滿足：任一球路（含發球）不超過全部擊球的 40%；六種球路都出現；五種發球、變化球、弓步、飛撲都出現；normal 與 hard 的平均拍數高於 easy；變化球次數 easy < normal < hard；hard 的每拍失誤率低於 easy。人類代理對 normal 的平均拍數 SHALL 在 5 到 10 之間，且人類代理的得分 SHALL 隨難度遞減。

#### Scenario: 同難度互打 200 分

- **WHEN** 跑 `npm run selfplay`
- **THEN** 實測 easy／normal／hard 平均拍數 3.99／5.93／5.91，最高佔比球路 25%／21%／31%，變化球 32／119／152 次，弓步 66／130／118 次，飛撲 108／125／106 次

#### Scenario: 人類代理對三種難度

- **WHEN** 人類代理對三種難度各跑 300 回合
- **THEN** 實測平均拍數 4.68／5.57／5.92，AI 得分率 42.0%／58.7%／66.0%
