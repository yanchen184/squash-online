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

每名球員 SHALL 有 0 到 100 的體力（`STAMINA_MAX`）。回合中速度超過 2.49 m/s（`0.8 × 3.7 × 0.84`）時每 tick 扣 0.045，否則每 tick 回 0.02；回合之間每 tick 回 0.12。弓步扣 5、飛撲扣 12、讓位扣 2、正面相撞扣 2。

體力低於 40（`STAMINA_LOW`）時，最高速 SHALL 從 1 線性降到體力 0 時的 0.78 倍，時機窗口 SHALL 從 1 線性降到 0.6 倍；體力低於 15（`STAMINA_SPENT`）時回球 SHALL 再鬆一級。HUD SHALL 顯示雙方體力條。

#### Scenario: 體力見底

- **WHEN** 球員體力為 0
- **THEN** 最高速為正常的 0.78 倍，時機窗口為 0.6 倍，回球變鬆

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
