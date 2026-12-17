# 操作與球路

## Purpose

定義六顆球路鍵、擊球瞬間方向微調、變化球與氣勢、時機圈，以及鍵盤與觸控的按鍵對應。不需蓄力。實作在 `src/sim/shots.ts`、`src/sim/match.ts`（`tryHits`、`timingWindow`）、`src/game/keys.ts`、`src/game/touch.ts`、`src/game/feel.ts`。鍵盤與觸控都只產生同一組輸入位元（`src/sim/input.ts`），由 `CombinedInput`（`src/game/input.ts`）合併後每個 tick 讀一次；連線對戰送給伺服器的也是這組位元。

## Requirements

### Requirement: 輸入位元

輸入 SHALL 為 13 個位元：前 1、後 2、左 4、右 8、抽球 16、短球 32、高球 64、殺球 128、反角 256、逆反角 512、變化 1024、弓步 2048、飛撲 4096。六顆球路鍵、弓步、飛撲為按下觸發（`EDGE_BITS`），方向與變化為按住生效。

#### Scenario: 按一下球路鍵

- **WHEN** 玩家按下一顆球路鍵
- **THEN** 下一個 tick 開始一次 22 tick 的揮拍，第 2 到第 17 tick 可擊中球，球路由那顆鍵決定

### Requirement: 鍵盤操作

鍵盤 SHALL 以方向鍵或 WASD 移動、左右 Shift 按住為變化；J 抽球、K 短球、L 高球、I 殺球、U 反角、O 逆反角；空白鍵弓步，280 ms（`DIVE_TAP_MS`）內再按一次送出飛撲。按下事件會鎖存到下一次讀取，短於一個 tick 的按鍵不會遺失。

#### Scenario: 連按兩下空白鍵

- **WHEN** 兩次空白鍵按下間隔不超過 280 ms
- **THEN** 第一次送出弓步，第二次送出飛撲

### Requirement: 觸控操作

手機與平板 SHALL 以觸控遊玩：左側為浮動搖桿（手指按下處即為搖桿中心，推動超過半徑 25% 才算有方向，單軸超過 38% 算該方向），右側為抽球、高球、殺球、短球、反角、逆反角、變化（按住）、弓步（連按兩下飛撲）八顆按鈕，每顆按鈕對應一個輸入位元。搖桿方向在擊球瞬間同樣決定直線或斜線、高低深淺。觸控與鍵盤 SHALL 產生同一組輸入位元，不另開輸入路徑。

觸控控制只在比賽、練習、教學進行中且操作模式為觸控時顯示：粗指標裝置（`pointer: coarse`）預設觸控，任何觸控點擊切到觸控，按鍵盤切回鍵盤。直式時畫面底部留給控制列，鏡頭以 `setViewOffset` 把球場畫在控制列上方；橫式時控制列疊在球場兩側下角。

#### Scenario: 八顆按鈕都在畫面內

- **WHEN** 在 iPhone 13 直式、Pixel 7 直式、iPhone 13 橫式進入比賽
- **THEN** 八顆按鈕的外框都在視窗內（`e2e/touch.spec.ts`）

#### Scenario: 鍵盤切回

- **WHEN** 觸控模式下按任一個方向鍵
- **THEN** 觸控控制隱藏，提示文字改為鍵盤操作

### Requirement: 六種球路

每顆球路鍵 SHALL 打出對應球路，目標（落地深度 z、前牆高度 y，單位 m）如下；z 從前牆起算，場長 9.75 m、短線 5.49 m：

| 鍵 | 球路 | 落點 | 前牆高度 | 旋轉 `top` |
|---|---|---|---|---|
| 抽球 | drive（直線）／cross（斜線） | 近側牆 0.45 m、z 6.99；斜線遠側牆 0.75 m、z 6.79 | 1.2 | 0.2 |
| 短球 | drop | 近側牆 0.45 m、z 2.0 | 0.72 | −0.8 |
| 高球 | lob | 近側牆 1.0 m、z 7.85 | 2.2 | 0.15 |
| 殺球 | kill | 近側牆 0.3 m、z 3.4 | 0.66 | −0.4 |
| 反角 | boast（先打近側牆） | 遠側 1.2 m、z 3.4 | 0.95 | −0.3 |
| 逆反角 | rboast（先打遠側牆） | 近側 1.3 m、z 3.6 | 1.05 | −0.3 |

#### Scenario: 殺球與逆反角合法

- **WHEN** 在最佳擊球點以 kill 或 rboast 擊球
- **THEN** 球先到前牆、高於 tin（`tests/depth.test.ts`）

### Requirement: 出手速度

出手速度 SHALL 以二分搜尋決定，讓帶著該旋轉與目前熱度的球第一次落地深度符合目標；整顆球飛到後牆才落地時，深度以展開路徑（`2 × 場長 − 落地 z`）計算。

#### Scenario: 高球飛到後牆

- **WHEN** 高球的目標深度超過場長
- **THEN** 以展開路徑 `2 × 9.75 − 落地 z` 比對目標深度

### Requirement: 方向微調

擊球瞬間按住的方向 SHALL 微調球路：抽球按往場中的左右為斜線（cross），往近側牆或不按為直線；短球、高球、殺球按往場中的左右改打遠側牆的斜線落點。前 SHALL 讓前牆高度 −0.18 m、落點縮短（短球與殺球 0.4 m，其他 0.7 m）；後 SHALL 讓前牆高度 +0.35 m、落點加深同樣距離。救球不受方向影響。

#### Scenario: 抽球按往場中

- **WHEN** 球在左半場，按住右並按抽球
- **THEN** 球路為 cross

### Requirement: 身後球只能救球

擊球點比球員中心更靠後牆 0.35 m（`BEHIND_Z`）以上時，任何球路鍵 SHALL 打出 retrieve（救球：高、落在場中 z 6.2），不能打出原本的球路。

#### Scenario: 身後按殺球

- **WHEN** 球已在身後 0.35 m 以上時按殺球
- **THEN** 球路為 retrieve

### Requirement: 截擊與高壓自動判定

球未落地即擊中 SHALL 記為截擊（`volley`）；擊球點高於 1.45 m（`OVERHEAD_Y`）SHALL 記為高壓（`overhead`）。兩者自動判定，不需另按鍵。

#### Scenario: 高點擊球

- **WHEN** 擊球點高度 1.6 m
- **THEN** `hit` 事件的 `overhead` 為 true

### Requirement: 時機圈

擊球點相對甜蜜點（揮拍第 9 tick）的偏差 `offset`（−1 到 1）SHALL 分為完美、好、鬆三段：`|offset|` ≤ 完美窗 為 perfect，≤ 完美窗 × 2.4 為 good，其餘 loose。完美窗依球路為：kill 0.14、drop 0.16、rboast 0.2、boast 0.24、cross 0.27、drive 0.3、lob 0.32、retrieve 0.32。

完美窗 SHALL 依球的位置縮小：離側牆 0.4 m 內乘 0.65，同時離前牆或後牆 1.2 m 內（角落）乘 0.5；體力低於 40 時再線性縮到體力 0 的 0.6 倍。

擊球後畫面 SHALL 顯示時機圈：半圓上的完美區、好區與實際擊球點，標示「完美！」「太早」或「太晚」。

#### Scenario: 窗口寬窄順序

- **WHEN** 比較中場的完美窗
- **THEN** kill < drop < boast < drive < lob

#### Scenario: 角落變窄

- **WHEN** 球貼側牆且在後牆角落
- **THEN** 完美窗為中場的 0.5 倍

### Requirement: 時機影響角度與力道

完美擊球 SHALL 只帶 25% 的時機誤差；其餘依誤差 `q` 移動前牆高度（每單位誤差太晚往下／太早往上，m）：serve 0.6／0.45、drive 與 cross 0.95／0.55、drop 0.6／0.5、lob 0.6／2.6、kill 0.45／0.6、boast 0.95／0.6、rboast 0.8／0.6、retrieve 0.6／0.8。力道 SHALL 在 `q < 0.18` 時為 1.05，否則為 `1 − 0.3q`，loose 再乘 0.9；loose 的球不帶下旋。

#### Scenario: 太晚擊球

- **WHEN** 在揮拍後段擊中球
- **THEN** 前牆高度比預定低

### Requirement: 回球變鬆

以下情況 SHALL 讓擊球品質降一級（perfect → good → loose）：弓步擊球、體力低於 15、擊球時移動速度超過 3.1 m/s；飛撲擊球一律為 loose。

#### Scenario: 弓步完美擊球

- **WHEN** 弓步擊球且時機在完美窗內
- **THEN** 品質為 good

### Requirement: 變化球與氣勢

按住變化鍵擊球 SHALL 打出變化球並花費氣勢：抽球、斜線、殺球為切削 slice（20，旋轉改為 −0.5）；高點（≥ 1.45 m）的抽球、斜線、殺球為高球跳殺 smash（30，出手速度上限 25 m/s）；短球為假動作短球 disguise（25）；高球、反角、逆反角為欺敵 deception（35）。救球與發球沒有變化球。

氣勢 SHALL 介於 0 到 100：perfect +8、good +3；回合第 8 拍起每拍再 +2；贏下 10 拍以上的回合 +12。氣勢不足時 SHALL 打出一般球，`hit` 事件 `denied` 為 true，畫面顯示「氣勢不足」。

對手面對 disguise 或 deception 時反應延遲 +9 tick、站位誤差 × 1.8（見電腦對手）。

#### Scenario: 氣勢不足

- **WHEN** 氣勢 5 時按住變化鍵打抽球
- **THEN** 打出一般抽球，`denied` 為 true，時機提示含「氣勢不足」

### Requirement: 視覺輔助

畫面 SHALL 顯示看得到的球拍、球的地面影子、球員觸及範圍圈，以及體力條與氣勢條；球可回擊且在範圍內時，範圍圈 SHALL 變色提示；氣勢足夠打最便宜的變化球時氣勢條變金色，體力低於 40 時體力條變警示色。

#### Scenario: 球進入觸及範圍

- **WHEN** 球可回擊且在玩家觸及範圍內
- **THEN** 觸及範圍圈變成提示色
