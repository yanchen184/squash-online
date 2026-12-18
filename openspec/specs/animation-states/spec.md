# 球員動畫狀態

## Purpose

模擬層對畫面層公開每名球員的動畫狀態、朝向與速度，讓美術 worker 依同一組名字做動畫。狀態由 `animationOf(state, side)`（`src/sim/anim.ts`）從模擬狀態推導，純函式，不影響模擬結果。

## Requirements

### Requirement: 動畫狀態名單

`animationOf` SHALL 回傳 `{ state, facing, speed, t }`，其中 `state` 只會是以下十個名字之一：`idle`、`run`、`shuffle`、`swing_fore`、`swing_back`、`lunge`、`dive`、`serve`、`celebrate`、`dejected`；`facing` 為朝向角（弧度，0 為面向前牆，正值往 +x 轉）；`speed` 為水平速度 m/s；`t` 為該狀態已持續的 tick 數。

#### Scenario: 回傳格式

- **WHEN** 畫面層在任一 tick 呼叫 `animationOf(state, 0)`
- **THEN** 得到上述四個欄位，`state` 為十個名字之一

### Requirement: 狀態判定順序

狀態 SHALL 依下列優先序判定：回合或比賽剛結束時，勝方 `celebrate`、敗方 `dejected`；倒地恢復中為 `dive`；lunge 中為 `lunge`；發球揮拍為 `serve`；揮拍中依球在身體右側或左側為 `swing_fore` 或 `swing_back`；速度 1.6 m/s 以上為 `run`；已在 `run`、上一 tick 帶著轉彎位元（`IN_GLIDE`）且速度大於 0.15 m/s 時維持 `run`，動畫計時不歸零；速度大於 0.15 m/s 為 `shuffle`；其餘為 `idle`。

#### Scenario: 正手揮拍

- **WHEN** 右手持拍的球員揮拍，球在身體右側
- **THEN** 狀態為 `swing_fore`

#### Scenario: 反手揮拍

- **WHEN** 球員揮拍，球在身體左側
- **THEN** 狀態為 `swing_back`

#### Scenario: 小碎步

- **WHEN** 球員以 1 m/s 移動
- **THEN** 狀態為 `shuffle`

#### Scenario: 得分慶祝

- **WHEN** 回合結束的停頓中
- **THEN** 得分方為 `celebrate`、失分方為 `dejected`

#### Scenario: 點地板掉頭不換動作

- **WHEN** 點地板跑步中改點身後的位置，轉彎時速度短暫降到 1.6 m/s 以下
- **THEN** 狀態一直是 `run`，`t` 持續累加（`tests/retarget.test.ts`）

### Requirement: 朝向

朝向 SHALL 在移動時轉向移動方向、靜止與揮拍時轉向球，每 tick 最多轉 0.25 弧度。

#### Scenario: 往後跑

- **WHEN** 球員往後牆跑
- **THEN** 朝向逐 tick 轉向後方

### Requirement: 動作對照表與後備

美術依 `docs/animation-states.md` 畫幀：每個狀態 8 幀、四個朝向（back、front、left、right），揮拍的接觸幀為 5.5。角色缺某個狀態或朝向時 SHALL 依 `STATE_FALLBACKS`（`src/art/fallback.ts`）改用後備狀態，left 與 right 互為鏡像；各球路與步法的差異由表現層變形疊加（見 game-feel），所以同一組狀態幀可用於所有角色。

#### Scenario: 缺 dive

- **WHEN** 角色沒有 `dive` 幀
- **THEN** 依序改用 `lunge`、`swing_fore`、`swing_back`、`shuffle`、`idle` 中第一個有的
