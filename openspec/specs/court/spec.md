# 球場與界線

## Purpose

定義「迴牆對決 WallRally」的球場尺寸、牆面界線與座標系統。模擬（`src/sim/`）只用這些常數判定，不依賴畫面，之後可直接放到伺服器跑。座標：x 為橫向、z 為離前牆距離（前牆 z=0）、y 為高度，單位公尺。

## Requirements

### Requirement: 球場尺寸

球場 SHALL 為寬 6.4 m、長 9.75 m 的封閉場地，常數定義在 `src/sim/constants.ts`（`COURT_W`、`COURT_L`）。

#### Scenario: 球員被限制在場內

- **WHEN** 球員持續往側牆或後牆移動
- **THEN** 球員中心距側牆與後牆 SHALL 至少保持球員半徑 0.34 m，不會走出場外

### Requirement: 前牆界線

前牆 SHALL 有三條界線：tin 上緣高 0.48 m、發球線高 1.78 m、出界線高 4.57 m。

#### Scenario: 擊中 tin

- **WHEN** 擊出的球打到前牆，接觸點高度不超過 tin 上緣
- **THEN** 該擊球者失分，失分原因記為 `tin`

#### Scenario: 擊中前牆出界線以上

- **WHEN** 擊出的球打到前牆，接觸點高度大於等於 4.57 m
- **THEN** 該擊球者失分，失分原因記為 `out`

### Requirement: 側牆與後牆出界線

側牆出界線 SHALL 從前牆 4.57 m 斜降到後牆 2.13 m（`sideOutHeight(z)`）；後牆出界線 SHALL 高 2.13 m；打到天花板 SHALL 算出界。

#### Scenario: 側牆出界

- **WHEN** 球打到側牆，接觸點高度大於等於該 z 位置的 `sideOutHeight(z)`
- **THEN** 最後擊球者失分，原因記為 `out`

#### Scenario: 後牆出界

- **WHEN** 球打到後牆，接觸點高度大於等於 2.13 m
- **THEN** 最後擊球者失分，原因記為 `out`

### Requirement: 地板界線與發球區

地板 SHALL 有短線（距前牆 5.49 m）、中線與左右兩個邊長 1.6 m 的發球區，發球區貼著短線後方與側牆。

#### Scenario: 發球區位置

- **WHEN** 發球方在右發球區發球
- **THEN** 發球者 SHALL 站在右發球區中心（`boxCenter('R')`），接發者站在對角後場（`receiverSpot('R')`）
