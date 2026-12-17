# 操作與球路

## Purpose

定義鍵盤操作與「擊球瞬間按住的方向 → 球路」對應，以及揮拍時機對角度與力道的影響。不需蓄力。實作在 `src/sim/shots.ts`、`src/game/keys.ts`。手機觸控操作本步未做。

## Requirements

### Requirement: 鍵盤操作

玩家 SHALL 用方向鍵或 WASD 移動，用 Space 或 J 揮拍；揮拍在按下瞬間觸發，不需蓄力。

#### Scenario: 揮拍

- **WHEN** 玩家按下 Space
- **THEN** 下一個 tick 開始一次 22 tick 的揮拍，其中第 2 到第 17 tick 可擊中球

### Requirement: 方向決定球路

擊球瞬間按住的方向 SHALL 決定球路：不按為直線抽球（drive）、左或右為斜線（cross）、前為短球（drop）、後為高吊（lob）、靠近側牆 1.25 m 內按前為反彈牆球（boast）。

#### Scenario: 不按方向

- **WHEN** 擊球瞬間沒按任何方向
- **THEN** 球路為 drive

#### Scenario: 靠牆按前

- **WHEN** 擊球瞬間按前，且球員距側牆小於 1.25 m
- **THEN** 球路為 boast

#### Scenario: 中場按前

- **WHEN** 擊球瞬間按前，且球員距兩側牆都大於等於 1.25 m
- **THEN** 球路為 drop

### Requirement: 揮拍時機影響角度與力道

擊球點相對甜蜜點（揮拍第 9 tick）的早晚 SHALL 改變打到前牆的高度：太早偏高、太晚偏低，越偏離越容易打進 tin 或出界。

時機誤差 `q`（0 到 1）SHALL 依球路移動前牆高度，每單位誤差的位移（太晚往下 / 太早往上，m）：serve 0.6 / 0.45、drive 與 cross 0.95 / 0.55、drop 0.6 / 0.5、lob 0.6 / 2.6、boast 0.95 / 0.6。力道 SHALL 在 `q < 0.18` 時為 1.05，否則為 `1 − 0.3q`；出手速度上限 SHALL 為 `SHOT_MAX_SPEED`（21 m/s）× 力道，揮拍失準的球不會比準時的快。

#### Scenario: 準時擊球

- **WHEN** 在揮拍第 9 tick 擊中球
- **THEN** 球打到該球路預定的前牆高度

#### Scenario: 太晚擊球

- **WHEN** 在揮拍後段擊中球
- **THEN** 前牆高度比預定低

### Requirement: 各球路的旋轉

擊出的球 SHALL 依球路帶固定旋轉（`top`，側旋皆為 0）：serve 0.1、drive 0.2、cross 0.2、lob 0.15、drop −0.8、boast −0.3。出手速度 SHALL 以二分搜尋決定，讓帶著該旋轉與目前熱度的球第一次落地深度符合球路目標；整顆球飛到後牆才落地時，深度以展開路徑（`2 × 場長 − 落地 z`）計算。

#### Scenario: 短球帶下旋

- **WHEN** 打出 drop
- **THEN** 球的 `spin.top` 為 −0.8

#### Scenario: 長球帶上旋

- **WHEN** 打出 drive
- **THEN** 球的 `spin.top` 為 0.2

### Requirement: 視覺輔助

畫面 SHALL 顯示看得到的球拍、球的地面影子、球員觸及範圍圈；球可回擊且在範圍內時，範圍圈 SHALL 變色提示。

#### Scenario: 球進入觸及範圍

- **WHEN** 球可回擊且在玩家觸及範圍內
- **THEN** 觸及範圍圈變成提示色
