# 球場與界線

## Purpose

定義「迴牆對決 WallRally」的球場尺寸、牆面界線、座標系統與出界判定。模擬（`src/sim/`）只用這些常數判定，不依賴畫面，之後可直接放到伺服器跑；畫面（`src/render/court.ts`）用同一組常數畫線。座標：x 為橫向（0 為左牆）、z 為離前牆距離（前牆 z=0）、y 為高度，單位公尺。

## Requirements

### Requirement: 球場尺寸

球場 SHALL 為寬 6.4 m、長 9.75 m 的封閉場地，常數定義在 `src/sim/constants.ts`（`COURT_W`、`COURT_L`）。界線寬 `LINE_W` = 0.05 m，球半徑 `BALL_RADIUS` = 0.07 m。

#### Scenario: 球員被限制在場內

- **WHEN** 球員持續往側牆或後牆移動
- **THEN** 球員中心距側牆與後牆 SHALL 至少保持球員半徑 0.34 m，不會走出場外

### Requirement: 界線位置以邊緣定義

出界線（前牆 4.57 m `FRONT_OUT`、後牆 2.13 m `BACK_OUT`、側牆斜線）的數值 SHALL 是線的下緣；tin（0.48 m `TIN`）與發球線（1.78 m `SERVICE_LINE`）的數值 SHALL 是線的上緣。畫面上的線依此擺放，線本身都算界外（出界線整條在界外側，tin 整條在 tin 內）。

#### Scenario: 畫出的線與判定一致

- **WHEN** 畫出前牆出界線、後牆出界線、tin、發球線與兩條側牆斜線
- **THEN** 前／後牆出界線的下緣 SHALL 等於 4.57 m／2.13 m，tin 上緣 SHALL 等於 0.48 m，發球線上緣 SHALL 等於 1.78 m，側牆斜線下緣在 z=0 SHALL 為 4.57 m、在 z=9.75 SHALL 為 2.13 m，且貼在各自的牆面上

### Requirement: 前牆界線

前牆 SHALL 有三條界線：tin、發球線、出界線。判定用 `wallCall('front', y)`：球碰到 tin（球底 `y - BALL_RADIUS` 不高於 tin 上緣）為 `tin`；球碰到出界線（球頂 `y + BALL_RADIUS` 不低於 4.57 m）為 `out`。

#### Scenario: 擊中 tin

- **WHEN** 擊出的球打到前牆，球底碰到或低於 tin 上緣 0.48 m
- **THEN** 該擊球者失分，失分原因記為 `tin`，畫面顯示「Down 打到 tin」

#### Scenario: 壓到前牆出界線

- **WHEN** 擊出的球打到前牆，球頂碰到 4.57 m 出界線
- **THEN** 該擊球者失分，失分原因記為 `out`

#### Scenario: 發球壓到發球線

- **WHEN** 發球打到前牆，球底碰到或低於發球線上緣 1.78 m（`aboveServiceLine` 為 false）
- **THEN** 發球失誤

### Requirement: 側牆與後牆出界線

側牆出界線 SHALL 從前牆 4.57 m 直線斜降到後牆 2.13 m（`sideOutHeight(z)`，在 z=4.875 為 3.35 m）；後牆出界線 SHALL 高 2.13 m；打到天花板 SHALL 算出界。球碰到斜線的判定 SHALL 以球與斜線的垂直距離計算：`y + BALL_RADIUS * hypot(1, 斜率) >= sideOutHeight(z)`。

#### Scenario: 側牆出界

- **WHEN** 球打到側牆，球緣碰到該 z 位置的斜線
- **THEN** 最後擊球者失分，原因記為 `out`

#### Scenario: 側牆斜線中段擦線

- **WHEN** 球在側牆中段（z≈5）以剛好擦到斜線的高度碰牆
- **THEN** 判定 SHALL 為 `out`；比擦線低 3 cm 的球 SHALL 判為界內

#### Scenario: 同高度在前段界內、在後段出界

- **WHEN** 球以 3.5 m 高度打到側牆
- **THEN** 靠前牆處（z=1）SHALL 為界內，靠後牆處（z=8）SHALL 為出界

#### Scenario: 後牆出界

- **WHEN** 球打到後牆，球頂碰到 2.13 m
- **THEN** 最後擊球者失分，原因記為 `out`

### Requirement: 出界在畫面上可辨識

每次出界判定 SHALL 送出 `out` 事件（含碰到的牆 `front`／`left`／`right`／`back`／`ceiling`、擊球方與接觸點座標）；tin 判定送出帶接觸點的 `tin` 事件。畫面收到後 SHALL 在接觸點顯示紅圈、在被碰到的那條線上顯示一段紅色亮條（約 1.8 秒淡出），並顯示裁判卡「Out 出界」，說明哪一方的球碰到哪條線、誰失分。

#### Scenario: 壓側牆斜線

- **WHEN** 玩家的球碰到左側牆斜線
- **THEN** 左牆接觸點出現紅圈、斜線上出現沿斜線方向的紅條，裁判卡顯示「Out 出界／你的球碰到左側牆出界線，你失分」

### Requirement: 後牆玻璃與後牆出界線的呈現

預設鏡頭在後牆後方。後牆 SHALL 畫成高 2.8 m（`GLASS_H`）的半透明玻璃面，兩側有直立邊框、頂端有橫框（`src/render/court.ts`），讓後牆出界線看得出是在牆面上、不是地板線。美術球場（`src/art/court/buildCourt.ts`）的後牆同樣保留顯示：高 2.6 m 的玻璃面、頂端橫框與兩側立柱（`back-post`），後牆出界線命名為 `line:back-out` 並使用獨立的透明材質；左右側牆斜線 SHALL 在後牆邊框處收尾於 2.13 m。後牆出界線平時以透明度 0.3（`BACK_LINE_DIM`）淡化顯示，球距後牆 3 m 內逐漸變亮，距後牆 1 m 內全亮（`backLineOpacity`）；後牆出界標記顯示期間該線全亮（`src/render/scene.ts`）。

#### Scenario: 預設視角

- **WHEN** 球在前場或中場
- **THEN** 後牆出界線以淡化透明度顯示在玻璃面上，玻璃邊框與側牆斜線在後牆角落相接

#### Scenario: 打到後牆出界線

- **WHEN** 球碰到後牆出界線
- **THEN** 後牆出界線全亮，接觸點出現紅圈與紅條，裁判卡顯示「Out 出界／你的球碰到後牆出界線，你失分」

### Requirement: 實心側牆與乾淨的後牆背景

美術球場兩面側牆與前牆 SHALL 是實心牆，只有後牆是玻璃（各主題 `glassWalls` 皆為 `{ left: false, right: false, back: true, front: false }`，`src/art/court/themes.ts`）。後牆玻璃上 SHALL 有三道淡白斜向反光條（`glass-glint`，透明度 0.04）。後牆後方 SHALL 沒有看台與觀眾，只有球場外圍地面（`apron`，主題 `background` 色）；各主題與 `court.json` 都沒有看台或觀眾欄位（`tests/render/court-layout.test.ts`）。只改外觀，後牆擊打、反彈與出界判定不變。

#### Scenario: 比賽中的後牆背景

- **WHEN** 手機直式 390×844 進入比賽、開場鏡頭結束
- **THEN** 左右側牆皆為實心，前牆清楚；後牆玻璃後方是單色地面，沒有看台與觀眾

### Requirement: 前牆上方的攝影師

前牆上緣左右兩角後方 SHALL 各有一名程式繪製的像素攝影師（`photographer`，`src/art/court/photographers.ts`），只露出上半身，不遮 tin、發球線與落點圈。閃光燈每 3～8 秒閃一次，興奮度大於 0.3 時改為 0.25～0.85 秒；興奮度由 `excite(amount)` 設定（取較大值，上限 1），每秒衰減 0.18。

#### Scenario: 手機比賽畫面

- **WHEN** 手機直式 390×844 進入比賽
- **THEN** 前牆上緣兩角看得到兩名拿相機的像素攝影師，前牆牆面與 tin 不被遮住

### Requirement: 地板界線與發球區

地板 SHALL 有短線（距前牆 5.44 m，`SHORT_LINE`）、從短線到後牆的中線，與左右兩個邊長 1.6 m 的發球區，發球區貼著短線後方與側牆。

#### Scenario: 發球區位置

- **WHEN** 發球方在右發球區發球
- **THEN** 發球者 SHALL 站在右發球區中心（`boxCenter('R')`），接發者站在對角後場（`receiverSpot('R')`）
