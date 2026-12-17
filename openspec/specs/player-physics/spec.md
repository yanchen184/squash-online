# 人的物理

## Purpose

定義球員移動、急停滑步、跨步撲球（lunge）與飛撲（dive）、球員碰撞、擊球範圍與揮拍時機窗口。實作在 `src/sim/player.ts` 與 `src/sim/match.ts`，純 TypeScript、固定 tick。數值集中在 `src/sim/constants.ts`，就是手感參數表。

## Requirements

### Requirement: 加速度與最高速

球員 SHALL 以每 tick 向目標速度靠近 22% 的方式加速，最高速 3.7 m/s；斜向移動 SHALL 正規化，不比直線快。

#### Scenario: 起步

- **WHEN** 靜止的球員按住一個方向
- **THEN** 約 0.3 秒內達到最高速的 90% 以上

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

揮拍時若球在一般範圍外、但在 1.45 m 內，球員 SHALL 自動往球的方向跨步，觸及範圍延長到 1.45 m；lunge 之後 SHALL 有 24 tick 恢復期，期間最高速降為 40%。

#### Scenario: 撲到遠球

- **WHEN** 揮拍時球距離 1.3 m、高度 0.5 m
- **THEN** 球員做 lunge 並擊中球，之後 24 tick 移動變慢

### Requirement: 飛撲（dive）

揮拍時若球很低（0.45 m 以下）且距離在 1.45 m 到 1.8 m 之間，球員 SHALL 飛撲救球，觸及範圍延長到 1.8 m；dive 之後 SHALL 有 60 tick 倒地恢復，期間不能移動與揮拍。

#### Scenario: 飛撲救球

- **WHEN** 揮拍時球距離 1.6 m、高度 0.3 m
- **THEN** 球員做 dive 並擊中球，之後 60 tick 不能動

### Requirement: 球員碰撞

兩名球員 SHALL 互不重疊：中心距離小於 0.68 m 時，各推開一半重疊距離。

#### Scenario: 擦身

- **WHEN** 兩名球員往同一點跑
- **THEN** 兩人中心距離維持至少 0.68 m
