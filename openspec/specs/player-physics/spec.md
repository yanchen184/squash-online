# 人的物理

## Purpose

定義球員移動、自動分腿、急停滑步、弓步（lunge）與飛撲（dive）、讓位、體力、球員碰撞、擊球範圍與揮拍時機窗口。實作在 `src/sim/player.ts` 與 `src/sim/match.ts`，純 TypeScript、固定 tick。數值集中在 `src/sim/constants.ts`，就是手感參數表。

## Requirements

### Requirement: 加速度與最高速

球員 SHALL 以每 tick 向目標速度靠近 22%（`PLAYER_ACCEL`）的方式加速。前後（z 軸）最高速 3.7 m/s（`PLAYER_SPEED`）；左右（x 軸）最高速 SHALL 為前後的 0.84 倍（`LATERAL_SPEED_FACTOR`，約 3.11 m/s）。斜向移動 SHALL 正規化，不比直線快。

#### Scenario: 起步

- **WHEN** 靜止的球員按住前或後
- **THEN** 約 0.3 秒內達到 3.7 m/s 的 90% 以上

#### Scenario: 前後比橫移快

- **WHEN** 球員分別按住後與右各 60 tick
- **THEN** 按後的位移大於按右的位移

### Requirement: 自動分腿（split step）

對手擊球的那一 tick（含發球），另一名球員若已站穩至少 6 tick（`SETTLE_MIN`，速度低於 0.5 m/s 的連續 tick 數，上限 24 = `SETTLE_FULL`），SHALL 自動分腿：之後 14 tick（`SPLIT_TICKS`）的加速係數乘上 `1 + 0.9 × clamp(0.4 + 0.6t, 0, 1)`，`t = (settle − 6) / 18`，加成範圍 1.36 到 1.9（`SPLIT_MAX_BOOST`），加速係數上限 0.6。站穩不到 6 tick SHALL 不觸發。

#### Scenario: 站穩後起步較快

- **WHEN** 球員站定 24 tick 後對手擊球，並立刻按住一個方向
- **THEN** 前 14 tick 的位移大於沒有分腿時的位移

### Requirement: 急停滑步

放開方向或反向時，若速度不超過 2.4 m/s，球員 SHALL 以每 tick 向目標速度靠近 30% 的方式煞車；若速度超過 2.4 m/s，SHALL 進入 8 tick 的滑步，滑步期間每 tick 速度乘上 0.88（`1 − SKID_BRAKE`），不能轉向也不能加速。揮拍中移動速度 SHALL 降為 55%。

#### Scenario: 全速放開

- **WHEN** 以最高速奔跑中放開方向鍵
- **THEN** 球員進入滑步，滑行一小段後停下

### Requirement: 點地板移動的轉彎

方向位元帶著轉彎位元（`IN_GLIDE`，65536）時，球員 SHALL 不進入滑步。按鍵方向與目前速度夾角超過 90°（原本會煞車的情況）且速度至少 0.3 m/s（`GLIDE_MIN_SPEED`）時改走轉彎：速度方向每 tick 最多轉 0.2 rad（`GLIDE_TURN`）朝向按鍵方向；還差 90° 以上時速度往 2.2 m/s（`GLIDE_CORNER_SPEED`，不超過該方向最高速）靠，差不到 90° 時往 `max(2.2, 最高速 × cos 剩餘角)` 靠；加速係數同一般移動，減速係數用急停滑步的 `SKID_BRAKE`（0.12），所以掉頭時速度不會比滑步掉得快。夾角在 90° 以內，或速度低於 0.3 m/s 時，照一般移動的加速與煞車。沒有轉彎位元時（鍵盤、AI）SHALL 照「急停滑步」。實作在 `src/sim/player.ts` 的 `glide`。

#### Scenario: 跑動中換到反方向的目標

- **WHEN** 點地板跑到全速後，改點身後的位置
- **THEN** 球員不滑步，畫弧線掉頭，轉彎途中速度不低於 1.6 m/s，最後停在新目標（`tests/retarget.test.ts`）

#### Scenario: 鍵盤反向照舊滑步

- **WHEN** 鍵盤全速往右後改按左
- **THEN** 球員進入滑步（`tests/retarget.test.ts`）

### Requirement: 擊球範圍與時機窗口

球員 SHALL 在揮拍的第 2 到第 17 tick 可擊中球，甜蜜點為第 9 tick；球的水平距離 SHALL 在 1.05 m 內、高度在 0.05 到 1.95 m 之間才算在範圍內。

#### Scenario: 範圍外揮空

- **WHEN** 揮拍有效時段內球距離 1.3 m
- **THEN** 一般揮拍打不到球（可能觸發 lunge，見下一條）

### Requirement: 跨步撲球（lunge）

弓步鍵（`IN_LUNGE`）在自己回合按下時 SHALL 預備弓步 16 tick（`LUNGE_ARM_TICKS`）。揮拍時若球在一般範圍外、但在 1.45 m（`LUNGE_REACH`）內且高度不超過 1.6 m（`LUNGE_MAX_Y`），且弓步或飛撲已預備、或該 tick 按著弓步或飛撲鍵，球員 SHALL 往球的方向跨 0.35 m 並擊球。沒有預備時 SHALL 不弓步、揮空。lunge 之後 SHALL 有 24 tick 恢復期，期間最高速降為 40%，並扣 5 點體力。

#### Scenario: 撲到遠球

- **WHEN** 按過弓步鍵後揮拍，球距離 1.3 m、高度 0.5 m
- **THEN** 球員做 lunge 並擊中球，之後 24 tick 移動變慢

#### Scenario: 沒按弓步鍵

- **WHEN** 沒按弓步鍵就揮拍，球距離 1.3 m
- **THEN** 揮空

### Requirement: 飛撲（dive）

飛撲鍵（`IN_DIVE`，鍵盤為 280 ms 內連按兩下弓步鍵）在自己回合按下時 SHALL 預備飛撲 16 tick（`DIVE_ARM_TICKS`）。揮拍時若球很低（0.45 m 以下）且距離在 1.45 m 到 1.8 m 之間，且飛撲已預備或按著飛撲鍵，球員 SHALL 往球的方向撲 0.6 m 並擊球；dive 之後 SHALL 有 60 tick 倒地恢復，期間不能移動與揮拍，並扣 12 點體力。

#### Scenario: 飛撲救球

- **WHEN** 按過飛撲鍵後揮拍，球距離 1.6 m、高度 0.3 m
- **THEN** 球員做 dive 並擊中球，之後 60 tick 不能動

### Requirement: 讓位移動

回合中對手的擊球回合按下弓步鍵，球員 SHALL 進入 18 tick（`CLEAR_TICKS`）讓位：朝遠離對手的方向以 3.4 m/s（`CLEAR_MOVE_SPEED`）移動，忽略方向鍵，扣 2 點體力。讓位中或恢復期中 SHALL 不能再次讓位。

#### Scenario: 對手擊球時讓位

- **WHEN** 對手回合中按下弓步鍵
- **THEN** 接下來 18 tick 球員遠離對手

### Requirement: 體力

每名球員 SHALL 有體力，上限 100（`STAMINA_MAX`），依打法調整（見「打法體力係數」）。回合中速度達 0.6 m/s（`STAMINA_REST_SPEED`）以上時，每 tick SHALL 扣 `0.07 × (速度 ÷ 該打法橫移最高速)`，倍數上限 1.5；低於 0.6 m/s 時每 tick 回 0.03，站在 T 點 1.2 m 內回 2 倍。回合之間每 tick SHALL 回 `0.01 + 0.0013 × 缺少的體力`，只回一部分；新的一局開始時再加 35（`STAMINA_GAME_REGEN`）。弓步扣 5、飛撲扣 12、讓位扣 2、正面相撞扣 2。實作在 `src/sim/stamina.ts`。

體力低於 50（`STAMINA_LOW`）時，最高速 SHALL 從 1 線性降到體力 0 時的 0.6 倍，加速度與急停減速 SHALL 一起降到 0.55 倍，時機窗口 SHALL 降到 0.6 倍；體力 0 時仍可移動。體力低於 15（`STAMINA_SPENT`）時回球 SHALL 再鬆一級。

#### Scenario: 體力見底

- **WHEN** 球員體力為 0
- **THEN** 最高速為正常的 0.6 倍，加速與急停為 0.55 倍，時機窗口為 0.6 倍，回球變鬆，仍可移動（`tests/stamina.test.ts`）

#### Scenario: 長回合耗體力

- **WHEN** 普通與困難 AI 各自同難度互打 200 分（`tests/stamina-report.test.ts`）
- **THEN** 每分結束時體力低於 40 的比例至少 30%，≥8 拍回合結束時更低；回合內跑得多的一方掉的體力比跑得少的一方多；體力低於 20 時的衝刺速度（p90）低於滿體力時的 85%

### Requirement: 擊球耗體力

每次擊球 SHALL 扣體力：重擊（殺球、高壓、扣殺）2.5、抽球 1.2、輕球（短球、高球、反角、逆反角、發球）0.5（`STAMINA_HIT_*`）。扣的量 SHALL 乘上力道係數（`shotStaminaCost` 的 `power`，按鍵為 1），供可調力道的輸入使用。

#### Scenario: 重擊扣得多

- **WHEN** 全能型球員殺球與放短球各一次
- **THEN** 殺球扣 2.5，短球扣 0.5

### Requirement: 打法體力係數

`STAMINA_STYLES`（`src/sim/stamina.ts`）SHALL 依打法調整體力與步速；打法由場上兩邊選到的角色決定（`src/game/characters.ts` 的 `lineupStyles`）：本機對 AI 與練習用玩家與 AI 對手的角色，線上對戰由房間（`src/net/room.ts`）用兩個座位的角色建局，打法放在狀態快照裡給雙方：

| 打法 | 角色 | 上限 | 最高速 | 跑步耗體 | 回復 | 重擊耗體 | 輕球耗體 |
|---|---|---|---|---|---|---|---|
| allround | 達達 | 100 | 1 | 1 | 1 | 1 | 1 |
| power | 小白 | 115 | 0.9 | 1 | 1 | 0.85 | 1 |
| speed | 包柏 | 100 | 1.1 | 1.12 | 1 | 1 | 1 |
| control | 吉米 | 100 | 1 | 1 | 1.12 | 1 | 0.88 |

每項係數與全能型差距 SHALL 不超過 20%。

#### Scenario: 開局體力照選到的角色

- **WHEN** 線上房間座位 0 選小白、座位 1 選吉米，雙方準備開局
- **THEN** 狀態快照裡兩位球員的 `style` 是 `power`、`control`（`tests/room.test.ts`），小白的體力上限是 115（`tests/characters.test.ts`）

#### Scenario: 打法對打勝率

- **WHEN** 普通 AI 以兩種打法對打，雙方換邊各打一半（`STAMINA_PAIRS=300 npx vitest run tests/stamina-report.test.ts`）
- **THEN** 六組對戰的得分率都在 40% 到 60% 之間

### Requirement: 球員碰撞

兩名球員 SHALL 互不重疊：中心距離小於 0.68 m 時，各推開一半重疊距離。接觸時沿連線的接近速度超過 1.6 m/s（`COLLIDE_HARD_SPEED`）為正面相撞：雙方速度 SHALL 乘 0.4，各扣 2 點體力；否則為擦身：雙方速度乘 0.92。

#### Scenario: 擦身

- **WHEN** 兩名球員往同一點跑
- **THEN** 兩人中心距離維持至少 0.68 m

#### Scenario: 正面相撞

- **WHEN** 兩名球員以各 2 m/s 迎面相撞
- **THEN** 雙方速度降為原本的 0.4 倍

#### Scenario: 擦身而過

- **WHEN** 兩名球員以接近速度 0.5 m/s 接觸
- **THEN** 雙方速度只降為原本的 0.92 倍

### Requirement: 自動追球

輸入帶 `IN_AUTO`、且這顆來球玩家還沒自己操作時，球員 SHALL 自動往預測擊球點移動，最高速為手動的 0.6 倍（`AUTO_SPEED_FACTOR`，`src/sim/autochase.ts:8`）。目標點以 `predictIntercept`（`src/sim/ai.ts`）用 0.6 倍速度算出，球員停在離擊球點 `REACH × 0.6` 處（`autoTarget`，`src/sim/autochase.ts:27`）；球往對手飛時目標為 T 點；不在 rally 中時沒有目標。每軸離目標 0.2 m 內（`AUTO_DEAD`）或預估 0.13 秒內會到時不再加速，不在目標旁來回抖。自動追球只產生方向位元，再走一般的加速與煞車（`movePlayer`，`src/sim/player.ts:200`）。

#### Scenario: 沒操作時慢慢跑向落點

- **WHEN** 對手擊球後玩家不按任何鍵、輸入只帶 `IN_AUTO`
- **THEN** 球員往預測擊球點移動，速度不超過最高速的 0.6 倍，到點後停下、不來回抖（`tests/autochase.test.ts`）

### Requirement: 自動追球的交還與重啟

每次擊球（含發球與練習餵球）後，雙方 SHALL 重新允許自動追球，並等 24 tick（`AUTO_REACT_TICKS`）才開始動（`rearmAuto`，`src/sim/match.ts:141`）。這顆球途中玩家只要按住方向（揮拍中除外）、按下球路鍵，或在自己回合按弓步或飛撲，SHALL 立刻改由玩家控制，直到下一次擊球（`Player.autoOff`）。整段計算只用比賽狀態，不用亂數，連線雙方結果一致。

#### Scenario: 玩家一動就交還控制

- **WHEN** 自動追球中玩家按住左
- **THEN** 該 tick 起 `autoOff` 為 true，放開後球員停下、不再自動移動（`tests/autochase.test.ts`）

#### Scenario: 關掉就不動

- **WHEN** 輸入不帶 `IN_AUTO`
- **THEN** 球員站著不動（`tests/autochase.test.ts`）

#### Scenario: 只靠自動追球比手動接得少

- **WHEN** 對簡單 AI 打 400 顆來球，揮拍時機照人類代理的誤差、移動只靠自動追球（`tests/autochase-report.test.ts`）
- **THEN** 回球率比站著不動高至少 5 個百分點，比手動全速跑低至少 5 個百分點
