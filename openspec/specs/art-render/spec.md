# art-render Specification

## Purpose

把 `src/art` 的美術素材接進遊戲畫面：美術球場、攝影師、特效與 sprite 球員。實作在 `src/render/artCourt.ts`、`src/render/spritePlayer.ts`、`src/art/fallback.ts` 與 `src/render/scene.ts`。畫面只讀模擬狀態，不改模擬；連線對戰、伺服器與登入不在本規格範圍。

## Requirements

### Requirement: 球場與角色選擇

設定頁 SHALL 提供球場選單（`club` 木地板俱樂部、`glass` 玻璃展示場），預設 `club`；角色在選角畫面選（見 characters 規格），預設 `dada`。兩者存在 localStorage；網址參數 `?court=` 與 `?player=` 可覆寫。

#### Scenario: 切換後重新整理

- **WHEN** 在設定頁選 `glass`、在選角畫面選 `baobo` 後重新整理
- **THEN** `window.__wallrallyArt` 回報 `court: 'glass'`、`character: 'baobo'`，選角畫面預設選包柏

#### Scenario: 非法設定值

- **WHEN** localStorage 存的球場、角色不在選項內
- **THEN** 退回預設值 `club`、`dada`；網址參數不在選項內時忽略該參數，沿用已存設定

### Requirement: 美術球場分層

美術球場載入完成後 SHALL 取代灰盒球場，依序畫背景、球場、攝影師、球員與特效；場上不畫觀眾。球打中 tin、回合結束、局與比賽結束、撲救與弓步擊球時 SHALL 呼叫 `CourtScene.excite`（`src/render/artCourt.ts`），讓前牆攝影師的閃光燈變頻繁。美術球場載入前 SHALL 先顯示灰盒球場，載入失敗時 SHALL 留在灰盒並在 console 記錄錯誤。

#### Scenario: 載入完成

- **WHEN** 開始一場比賽且美術素材載入完成
- **THEN** `window.__wallrallyArt.ready` 為 true，畫面顯示所選球場的背景與前牆兩角的攝影師，沒有觀眾

### Requirement: 開場鏡頭

單機比賽（`match`）與連線對戰（`online`）開始時 SHALL 播一段開場鏡頭（`src/render/camera.ts`）：鏡頭先在後牆後方高處俯看整個球場（`ESTABLISH_POSE`），停 0.9 秒（`ESTABLISH_HOLD`），再以 smoothstep 緩動到比賽鏡頭，總長 2.6 秒（`ESTABLISH_SECONDS`）。開場鏡頭只用於畫面輸出（`shotCamera`）；點擊判定、`screenOf` 與 e2e 一律使用比賽鏡頭。系統設定減少動態效果（reduceMotion）時 SHALL 略過開場鏡頭。`window.__wallrally.establishing()` 回報開場鏡頭是否進行中。

#### Scenario: 開場俯看整個球場

- **WHEN** 進入單機比賽
- **THEN** `establishing()` 為 true 期間，畫面看得到整個球場的地板、四面牆與兩名球員；結束後推進到比賽鏡頭

### Requirement: 擊球與撞牆特效

畫面 SHALL 依模擬事件播放特效：擊球出現火花（撲救、弓步或強力抽球用大火花，並揚起塵土）；球撞牆留下會淡出的牆痕，速度大於 9 m/s 時加火花；落地揚起塵土；球帶殘影拖尾，換回合或瞬移時清除拖尾。

#### Scenario: 撲救擊球

- **WHEN** 球員以 `dive` 擊中球
- **THEN** 擊球點出現大火花與塵土，攝影師閃光燈變頻繁

### Requirement: 依模擬狀態切換動畫

每位球員 SHALL 依模擬的動畫狀態從 manifest 選幀；朝向由模擬的 facing 角度換算（0 為面向前牆即 `back`，+π/2 為 `right`），切換有 0.17 rad 遲滯。`run`、`shuffle` 的播放速率依移動速度調整（見 art-animation）。揮拍與發球的第 5.5 幀 SHALL 對齊模擬的擊球甜蜜點 tick（`SWING_SWEET`），之後播完到 `SWING_TICKS`；弓步與撲救依恢復 tick 播完。`idle`、`run`、`shuffle` 之間切換 SHALL 沿用目前循環的小數相位，不從第一幀重播；從單次動作或其他循環狀態進入時從頭播。準備姿勢在球靠近程度達 0.55 時擺出，降到 0.45 以下才放回。球員 sprite 每次繪製前 SHALL 把錨點投影位置對齊到繪圖緩衝區的整數像素。

#### Scenario: 揮拍到擊球點

- **WHEN** 揮拍進行到 `SWING_SWEET` tick
- **THEN** 顯示接觸幀（第 5 或 6 幀）

#### Scenario: 跑步轉側移不重播

- **WHEN** 球員在 `run` 播到 3.375 輪時減速進入 `shuffle`
- **THEN** `shuffle` 從 0.375 輪的位置接著播

### Requirement: 缺幀退回同角色最接近狀態

當某角色某狀態某朝向沒有幀時，SHALL 依退回表找同一角色已有的狀態：`dive` → `lunge` → `swing_fore` → `swing_back` → `shuffle` → `idle`；`lunge` → `swing_fore` → `swing_back` → `shuffle` → `idle`；`swing_fore` ↔ `swing_back` → `idle`；`serve` → `swing_fore` → `idle`；`celebrate`、`dejected` → `idle`；`run` ↔ `shuffle` → `idle`。每個候選先試原朝向，再試左右鏡像。SHALL NOT 使用另一位角色的幀（整份幀表都還沒交的角色除外，見 characters「缺圖可玩」）。退回只讀幀表，補上素材並重新產生 `<player>.json` 後自動改用新幀，不需改程式。

#### Scenario: Mira 撲救

- **WHEN** Mira 的 `dive` 與 `lunge` 都沒有幀，而 `swing_fore` 有
- **THEN** 顯示 Mira 的 `swing_fore`，不顯示 Kai 的任何幀

#### Scenario: 鏡像另一側

- **WHEN** 某狀態只有 `right` 朝向，請求同狀態的 `left`
- **THEN** 畫 `right` 的幀並左右翻轉，不退到下一個狀態

#### Scenario: 兩側都沒有

- **WHEN** Mira 的 `swing_back` 只有 `back` 朝向，請求 `swing_back/left`
- **THEN** 顯示 Mira 的 `swing_fore/left`

#### Scenario: 幀表少了狀態

- **WHEN** 某角色的幀表只有 `idle`（其他狀態的鍵不存在），用它打完一局
- **THEN** 每個狀態都畫 `idle`，不丟例外；美術預覽工具選到缺圖狀態時顯示借用的幀並標註「（缺圖，暫用待機 idle）」

#### Scenario: 整份幀表都畫不出來

- **WHEN** 幀表沒有任何有幀的狀態
- **THEN** 顯示灰模，不丟例外

### Requirement: 載入順序與效能

首屏 SHALL 只載入 `idle`、`run`、`shuffle` 三張 sheet 與所選球場，其餘狀態在背景載入；未載入的狀態 SHALL 先用已載入的退回狀態。素材全部為 WebP。比賽中 1280×720 畫面 SHALL 維持至少 60 fps；裝置跟不上時 SHALL 降低繪製解析度（pixel ratio）換取幀率。

#### Scenario: 剛開賽就揮拍

- **WHEN** `swing_fore` sheet 還沒載入時球員揮拍
- **THEN** 顯示已載入的退回狀態，不顯示空白

#### Scenario: 裝置跟不上就降解析度

- **WHEN** 連續一秒平均幀率低於 50 fps
- **THEN** pixel ratio 降 0.25，最低到 0.5；連續 3 秒高於 58 fps 才升回，最高不超過裝置像素比與 2 的較小者
