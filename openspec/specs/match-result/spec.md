# 比賽畫面與結算

## Purpose

定義比賽中的 DOM HUD 與比賽結束後的結算畫面。結算標題依「觀看者」是誰而定。統計由 `src/game/stats.ts` 的 `addEvents` 從模擬事件累加，不改模擬狀態。

## Requirements

### Requirement: HUD

比賽中 SHALL 以 DOM 顯示雙方比分、對手難度、局數與暫停鈕；線上模式另顯示延遲。

#### Scenario: 得分更新

- **WHEN** 一方贏得一回合
- **THEN** HUD 比分立即更新

### Requirement: 結算畫面依觀看者

比賽結束時 SHALL 顯示結算畫面，標題依觀看者勝負顯示「你贏了」或「你輸了」，顯示局數，提供再來一場（同難度重開）與回主選單。

#### Scenario: 玩家贏

- **WHEN** 觀看者贏得比賽
- **THEN** 結算標題為「你贏了」，`data-winner="you"`

#### Scenario: 玩家輸

- **WHEN** 觀看者輸掉比賽
- **THEN** 結算標題為「你輸了」，`data-winner="ai"`

### Requirement: 比賽統計

結算畫面 SHALL 列出回合數、最長回合拍數、觀看者各球路（直線、斜線、短球、反角、高球）次數，以及 let 與 stroke 次數。發球計入拍數但不計入球路；let 重打的那一回合拍數歸零、不計入回合數。

#### Scenario: 統計累加

- **WHEN** 一回合打了 6 拍後得分
- **THEN** 回合數加 1，最長回合至少為 6（`tests/game-ui.test.ts`）

#### Scenario: let 不算回合

- **WHEN** 回合中判 let
- **THEN** let 次數加 1，回合數不變，目前拍數歸零
