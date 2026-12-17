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

### Requirement: 球員碰撞

兩名球員 SHALL 互相推開、不可重疊；碰撞本身不中斷回合，是否重打由「干擾判定」決定。

#### Scenario: 球員相撞

- **WHEN** 兩名球員中心距離小於 0.68 m
- **THEN** 兩人各被推開一半的重疊距離

### Requirement: 干擾判定（let／stroke／no let）

比賽回合中，輪到回擊的一方（擊球者）與對手中心距離小於 0.85 m（`SWING_SPACE`），且擊球者往球的方向移動時被擋住、或開始揮拍時對手在揮拍空間內，系統 SHALL 自動判定一次（每拍最多一次），依序：擊球者本來就救不到球 → no let（`unreachable`）；對手正以至少 1.2 m/s 遠離擊球者 → no let（`cleared`）；對手站在擊球點到前牆的直線或斜線上（距離小於球員半徑加 0.15 m）→ stroke（`onShotLine`），擊球者得分；其餘 → let，這分重打，原因為 `blockedPath` 或 `swingSpace`。判定發出 `decision` 事件，畫面以裁判卡顯示標題與一句說明。實作在 `src/sim/interference.ts` 的 `judgeInterference`。

#### Scenario: 擋住到球路線

- **WHEN** 擊球者往球移動時撞上沒有在讓開的對手，對手不在擊球線上，且擊球者救得到球
- **THEN** 判 let（`blockedPath`），這分由同一發球方重發，裁判卡顯示「Let 重打」

#### Scenario: 揮拍空間不足

- **WHEN** 擊球者開始揮拍時對手在 0.85 m 內，對手不在擊球線上
- **THEN** 判 let（`swingSpace`）

#### Scenario: 站在擊球線上

- **WHEN** 干擾發生且對手站在擊球點到前牆的直線或斜線上
- **THEN** 判 stroke，擊球者得分，裁判卡顯示「Stroke 判得分」

#### Scenario: 已盡力讓開

- **WHEN** 干擾發生但對手正以至少 1.2 m/s 遠離擊球者
- **THEN** 判 no let（`cleared`），回合繼續

#### Scenario: 救不到的球

- **WHEN** 干擾發生但擊球者在球到達前（容許 10 tick）跑不到擊球點
- **THEN** 判 no let（`unreachable`），回合繼續

### Requirement: 讓位鍵

比賽回合中，對手的擊球回合按下弓步鍵，球員 SHALL 進入讓位（見人的物理規格），模擬 SHALL 發出 `{ type: 'clear', side }` 事件。讓位期間球員朝 3.4 m/s 加速遠離對手；遠離速度達到 1.2 m/s 後被判干擾時 SHALL 判 no let（`cleared`）。

#### Scenario: 讓位後不被判 stroke

- **WHEN** 球員讓位中遠離速度已達 1.2 m/s，對手揮拍時兩人仍在 0.85 m 內
- **THEN** 判 no let（`cleared`），回合繼續

### Requirement: 確定性

模擬 SHALL 為純函式 `step(state, inputs)`，不讀畫面、時間或全域亂數；同一種子與同一串輸入 SHALL 產生完全相同的狀態。

#### Scenario: 重播一致

- **WHEN** 用同一種子與同一串輸入各跑一次完整比賽
- **THEN** 兩次每個 tick 的狀態完全相同（`tests/determinism.test.ts`）
