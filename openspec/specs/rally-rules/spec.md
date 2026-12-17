# 回合規則判定

## Purpose

定義一回合中的合法擊球與失分判定：球必須先到前牆、可先碰側牆、可截擊或落地一次後回擊、兩跳或 tin 或出界失分、發球須過發球線並落到對角後場。實作在 `src/sim/match.ts` 的 `applyContacts`，以 60 Hz 固定步長推進，相同種子與輸入 SHALL 得到相同結果。

## Requirements

### Requirement: 擊球須先到前牆

每次擊球後，球 SHALL 在落地前打到前牆（tin 以上、出界線以下）；途中可以先碰側牆。

#### Scenario: 先碰側牆再到前牆

- **WHEN** 擊出的球先碰側牆、再打到前牆合法區域
- **THEN** 回合繼續，球變成可回擊

#### Scenario: 沒到前牆就落地

- **WHEN** 擊出的球在打到前牆之前落地
- **THEN** 擊球者失分，原因記為 `notFront`

### Requirement: 截擊或一跳回擊

球到前牆後，對手 SHALL 可以在球落地前截擊，或在落地一次後回擊；同一人不可連續擊球（練習模式除外）。

#### Scenario: 兩跳

- **WHEN** 球到前牆後在地板彈第二次仍無人回擊
- **THEN** 最後擊球者得分，原因記為 `double`

#### Scenario: 截擊

- **WHEN** 球到前牆後尚未落地，對手在揮拍有效時段內且球在觸及範圍內
- **THEN** 擊球成立

### Requirement: 發球

發球者 SHALL 站在發球區內，發球 SHALL 打到前牆發球線以上、不得先碰側牆，第一次落地 SHALL 落在對角後場四分之一區。發球階段發球者不能移動；8 秒內沒揮拍時 SHALL 自動發出一般發球。

#### Scenario: 發球低於發球線

- **WHEN** 發球打到前牆，高度低於 1.78 m
- **THEN** 發球方失分，原因記為 `serveFault`

#### Scenario: 發球落點錯誤

- **WHEN** 發球第一次落地不在對角後場四分之一區
- **THEN** 發球方失分，原因記為 `serveFault`

#### Scenario: 發球逾時

- **WHEN** 發球階段開始後 8 秒發球者都沒揮拍
- **THEN** 系統自動發出一般發球

### Requirement: 球員碰撞（簡化，待確認）

兩名球員 SHALL 互相推開、不可重疊；本作不判 let 與 stroke（阻擋重打與阻擋判分），回合照常繼續。此簡化為「待確認」，正式壁球規則的 let/stroke 判定尚未決定是否加入。

#### Scenario: 球員相撞

- **WHEN** 兩名球員中心距離小於 0.68 m
- **THEN** 兩人各被推開一半的重疊距離，不中斷回合、不判 let 或 stroke

### Requirement: 確定性

模擬 SHALL 為純函式 `step(state, inputs)`，不讀畫面、時間或全域亂數；同一種子與同一串輸入 SHALL 產生完全相同的狀態。

#### Scenario: 重播一致

- **WHEN** 用同一種子與同一串輸入各跑一次完整比賽
- **THEN** 兩次每個 tick 的狀態完全相同（`tests/determinism.test.ts`）
