# 計分

## Purpose

定義 PAR（每球得分制）計分、局與場的勝負，以及發球權與發球區的輪替。實作在 `src/sim/scoring.ts`，為純函式，單元測試在 `tests/scoring.test.ts`。

## Requirements

### Requirement: 每球得分

每一回合 SHALL 由贏球的一方得 1 分，不論誰發球。

#### Scenario: 接發方贏球

- **WHEN** 接發方贏得一回合
- **THEN** 接發方加 1 分，並取得發球權，從右發球區發球

#### Scenario: 發球方贏球

- **WHEN** 發球方贏得一回合
- **THEN** 發球方加 1 分，繼續發球並換到另一個發球區

### Requirement: 一局 11 分、10:10 後須領先 2 分

一局 SHALL 在某方達到 11 分且領先至少 2 分時結束。

#### Scenario: 11:9 結束

- **WHEN** 比分 10:9，領先方再得 1 分
- **THEN** 該局以 11:9 結束

#### Scenario: 10:10 延長

- **WHEN** 比分 10:10 後一方得分成為 11:10
- **THEN** 該局不結束，直到一方領先 2 分（例如 12:10）

### Requirement: 一局制與三局兩勝

比賽 SHALL 支援一局制（bestOf 1）與三局兩勝（bestOf 3）。對戰電腦時玩家可選一局或三局；贏下一局的一方 SHALL 在下一局先發球，比分歸零。

#### Scenario: 三局兩勝

- **WHEN** bestOf 為 3，一方贏得第 2 局
- **THEN** 比賽結束，該方為勝者

#### Scenario: 局間換局

- **WHEN** 一局結束但比賽未結束
- **THEN** 下一局比分 SHALL 為 0:0，由上一局勝者從右發球區發球
