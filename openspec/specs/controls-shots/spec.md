# 操作與球路

## Purpose

定義六顆球路鍵、擊球瞬間方向微調、變化球與氣勢、時機圈，以及鍵盤與觸控的按鍵對應。不需蓄力。實作在 `src/sim/shots.ts`、`src/sim/match.ts`（`tryHits`、`timingWindow`）、`src/game/keys.ts`、`src/game/touch.ts`、`src/game/simple.ts`、`src/game/pull.ts`、`src/game/steer.ts`、`src/game/feel.ts`。鍵盤與觸控都只產生同一組輸入位元（`src/sim/input.ts`），由 `CombinedInput`（`src/game/input.ts`）合併後每個 tick 讀一次；連線對戰送給伺服器的也是這組位元。

## Requirements

### Requirement: 輸入位元

輸入 SHALL 為 13 個位元：前 1、後 2、左 4、右 8、抽球 16、短球 32、高球 64、殺球 128、反角 256、逆反角 512、變化 1024、弓步 2048、飛撲 4096；8192 與 16384 為手抖等級（見「拉弓擊球」）。六顆球路鍵、弓步、飛撲為按下觸發（`EDGE_BITS`），方向與變化為按住生效。第 15 位元 `IN_AUTO`（32768）SHALL 表示「自動追球」開啟：設定「自動追球」打開、且沒有正在拉的揮拍手勢時，本機與連線對戰每個 tick 都送出這個位元（`autoChaseBit`，`src/main.ts:481`）。教學與 AI 不送這個位元。行為見 player-physics 的「自動追球」。第 16 位元 `IN_GLIDE`（65536）為點地板移動的轉彎位元（見「點地板移動」）。伺服器以 `INPUT_MASK` 131071 收下（`src/sim/input.ts:29`）。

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

觸控控制只在比賽、練習、教學進行中、操作模式為觸控、且設定「觸控操作」為進階時顯示：粗指標裝置（`pointer: coarse`）預設觸控，任何觸控點擊切到觸控，按鍵盤切回鍵盤。直式時畫面底部留給控制列，鏡頭以 `setViewOffset` 把球場畫在控制列上方；橫式時控制列疊在球場兩側下角。

#### Scenario: 八顆按鈕都在畫面內

- **WHEN** 在 iPhone 13 直式、Pixel 7 直式、iPhone 13 橫式進入比賽
- **THEN** 八顆按鈕的外框都在視窗內（`e2e/touch.spec.ts`）

#### Scenario: 鍵盤切回

- **WHEN** 觸控模式下按任一個方向鍵
- **THEN** 觸控控制隱藏，提示文字改為鍵盤操作

### Requirement: 自動追球設定

設定頁 SHALL 有「自動追球」開關（`data-testid="set-autochase"`），預設開啟，存在 localStorage（`wallrally.settings.v1` 的 `autoChase`，`src/game/settings.ts:30`）；存的值不是布林時 SHALL 用預設值。

#### Scenario: 預設開啟、關掉後保留

- **WHEN** 沒有存過設定，或存的是 `{"autoChase":false}`
- **THEN** 前者 `autoChase` 為 true，後者為 false（`tests/game-ui.test.ts`）

### Requirement: 觸控操作設定

設定「觸控操作」SHALL 有「簡單」與「進階」兩種；粗指標裝置（`pointer: coarse`）預設簡單，其他預設進階；網址參數 `?controls=simple|advanced` 覆寫並存入設定。簡單模式隱藏搖桿與八顆按鈕，主選單顯示一行觸控說明（`data-testid="simple-line"`），直式與橫式都可玩。簡單模式的手勢只產生「輸入位元」列出的位元，連線對戰送出的也是這組位元。

#### Scenario: 手機預設簡單

- **WHEN** 粗指標裝置第一次開啟遊戲
- **THEN** 「觸控操作」為簡單，主選單顯示觸控說明，比賽中不顯示八顆按鈕（`tests/simple-controls.test.ts`、`e2e/simple.spec.ts`）

### Requirement: 點地板移動

手指按下後移動不到死區（`PullTune.deadPx`，預設 14 px）就放開 SHALL 算點擊：點到的地板位置成為移動目標並在地上畫標記，再點一次就換新目標。每個 tick 依玩家到目標的方向送出前後左右位元，並帶上轉彎位元 `IN_GLIDE`（`steerBits`，`src/game/steer.ts`），跑動中換目標時沿弧線轉向、不滑步（見人的物理「點地板移動的轉彎」）；距離 0.22 m（`ARRIVE_RADIUS`）內視為到達並清除目標。

標記（`MoveMarker`，`src/render/moveMarker.ts`）SHALL 是平貼地板的四個立體箭頭，從四周指向目標點，萊姆綠（0xa6ff4d）頂面、較深的側面，每個箭頭下方有影子；顏色不同於自己的落點圈與對手的落點圈。點下後 200 ms（`MARKER_IN`）內箭頭從距中心 0.8 m 收到 0.34 m、不透明度從 0 到 1；到達後 240 ms（`MARKER_OUT`）內淡出。換新目標時舊標記立刻消失、新標記從頭播放。減少動態時箭頭不移動，只改不透明度。滑鼠點地板在簡單與進階模式都有效。

#### Scenario: 點地板跑過去

- **WHEN** 簡單模式下點一下球場地板
- **THEN** 地上出現目標標記，玩家跑到該點後停下（`tests/simple-controls.test.ts`、`e2e/simple.spec.ts`）

#### Scenario: 跑動中改點 B

- **WHEN** 在模擬的 iPhone 13 直式上點 A，跑到 2.6 m/s 以上後點身後的 B
- **THEN** 標記立刻跳到 B 並從頭收合；離 B 0.9 m 以前速度不低於 1.6 m/s，動畫一直是 `run` 且動畫計時不歸零，最後停在 B 的 0.4 m 內，標記淡出（`e2e/move.spec.ts`、`tests/move-marker.test.ts`）

### Requirement: 拉弓擊球

手指按下後拉出超過死區再放開 SHALL 算一次擊球，放開時送出球路鍵；拉的起點可在螢幕任何位置（相對拖曳），手指不必蓋住球。拉的方向是球的方向（畫面上方＝前牆），放開前 90 ms 的拉動速度決定球速，拉的長度決定高度；長度以拉弓半徑為 1（視窗短邊 30%，夾在 90～140 px），速度以半徑/秒計。偏離正上方 15°～60° 另加左或右位元打直線或斜線；偏離超過 120°（往自己身後拉）SHALL 送出反角鍵加後退位元，打後牆球（見「後牆球」）。手指路徑偏離起點到終點直線的最大距離佔拉長的 10%、20%、32% 以上時，SHALL 在輸入位元帶上手抖等級 1～3（`wobbleLevel`，`src/game/pull.ts`）。放開時揮拍未就緒最多等 12 tick，送出後方向位元維持 24 tick。擊球品質仍由時機圈決定。

#### Scenario: 拉法對應球路

- **WHEN** 拉弓分別為：偏離正上方超過 60° 指向近側牆／遠側牆；長度 < 0.45 且慢；長度 < 0.45 且中速或快；長度 0.45～0.75；長度 ≥ 0.75 且快；長度 ≥ 0.75 且慢或中速（快慢門檻見「拉弓手感曲線」）
- **THEN** 依序打出反角／逆反角、短球、抽球、抽球、殺球、高球（`keyFor`，`src/game/pull.ts`；`tests/simple-controls.test.ts`）

#### Scenario: 三種好拉的手勢

- **WHEN** 在半徑 117 px（390×844 直式）以 60 Hz 取樣的模擬手指拉弓：22～50 px、200～450 ms 慢拉後停住（短球）；95～150 px、70～150 ms 快甩、手指還在動就放開（殺球）；85～140 px、250～550 ms 慢拉（高球）
- **THEN** 各自打出該球路的比例都 ≥ 80%（`tests/gestures.test.ts`、`scripts/feel/gestures.ts`）；在 iPhone 13 上實際拉出這三種手勢，放開前文字依序顯示並打出短球、殺球、高球（`e2e/guides.spec.ts`）

#### Scenario: 手機打完一局

- **WHEN** 在模擬的 iPhone 13 直式與橫式上，只用點地板與拉弓對簡單 AI 打球
- **THEN** 拉弓能把球打回前牆，打完至少一局且沒有錯誤（`e2e/simple.spec.ts`）

### Requirement: 拉弓手感曲線

拉弓的長度與力道 SHALL 由 `src/game/pulltune.ts` 的 `DEFAULT_TUNE` 算出（手感數值都集中在這裡），曲線都不是線性：

- 長度＝((距離 − 死區) / (半徑 − 死區))^`lengthGamma`（預設 0.8），夾在 0～1；死區內為 0。
- 力道＝1 − exp(−(速度 − `speedDead`) / `speedK`)（預設 0.6 半徑/秒、6），低於 `speedDead` 的手抖不加力，越快越接近 1 但不超過。
- 力道 ≥ 0.21 為中速、≥ 0.6 為快（約 2.0 與 6.1 半徑/秒）；長度 ≥ 0.45 為中、≥ 0.75 為高。

#### Scenario: 死區與手抖

- **WHEN** 拉的距離在死區內，或速度低於 `speedDead`
- **THEN** 長度或力道為 0；拉超過半徑長度為 1，再快力道也不超過 1（`tests/feel/feel.test.ts`）

### Requirement: 瞄準吸附

拉的角度 SHALL 吸附：落在直線（0°）、前牆角斜線（±35°）、反角（±80°）任一條 ±10°（`snapDeg`）內時，依強度往該線拉近；強度對簡單 AI 與練習為 1、一般 AI 與線上為 0.6、困難 AI 為 0.25。箭頭照吸附後的角度畫，讓玩家看到瞄準已對齊哪條線；球路只分直線、左右斜線、反角三檔，吸附窗不跨 15° 與 60° 門檻，所以吸附不改變打出的球路。

#### Scenario: 吸附到最近的線

- **WHEN** 拉 7° 或 30°，強度 1
- **THEN** 分別變成 0° 與 35°；強度 0.5 時 30° 變 32.5°；55° 不在任何線 ±10° 內，維持 55°（`tests/feel/feel.test.ts`）

### Requirement: 預拉緩衝

放手時若揮拍會在甜蜜點之前碰到球，SHALL 最多延後 150 ms（`bufferMs`，9 tick）再揮，讓球在甜蜜點被擊中；超過緩衝仍太早才算失準。球已到甜蜜點時放手後下一個 tick 就揮拍，不等網路。

#### Scenario: 太早放手

- **WHEN** 球還沒到甜蜜點就放手，差距在 150 ms 內
- **THEN** 揮拍延後到球在甜蜜點時擊中；球已到甜蜜點時放手後下一個 tick 揮拍（`tests/feel/feel.test.ts`）

### Requirement: 拉弓預覽

拉動途中 SHALL 即時顯示預覽：手指走過的軌跡、從按下點畫出的箭頭（方向＝球的方向、長度＝高度、顏色＝球速：慢藍、中黃、快紅），旁邊寫出球路、高度、球速（例如「短球．低．慢」），並畫一條弧線示意高度；手指周圍不畫長度刻度圈。`#pull` 的 `data-active`、`data-shot`、`data-height`、`data-pace` 同步這些值；放開或取消後隱藏。

拉動途中 SHALL 同時在地上畫落點圈：`predictLanding`（`src/game/aim.ts`）從目前的模擬狀態，用跟真的放手同一套每 tick 按鍵邏輯（`pressTick`，`src/game/press.ts`：預拉緩衝、走向移動目標、弓步／飛撲鍵）一路呼叫 `step` 往前推，最多 90 tick，取自己擊中那一刻的球，算出前牆接觸點、飛行弧線與前牆後第一次落地點；途中回合結束或沒擊中就不畫。同一個模擬狀態、球路、緩衝、移動目標只算一次。拉到更高一級球路與拉滿時，手機震動並播放刻度音（拉滿較強）。

#### Scenario: 拉弓時看到箭頭

- **WHEN** 手指按住並拉出超過死區（`PullTune.deadPx`，預設 14 px）
- **THEN** `#pull` 的 `data-active` 為 `true` 並顯示箭頭與文字（`e2e/simple.spec.ts`）

#### Scenario: 停住時重算球路

- **WHEN** 拉長快甩後手指停住不放
- **THEN** 文字與箭頭每個 tick 依最近 90 ms 的速度重算，從殺球變回高球（`tests/simple-controls.test.ts`）

### Requirement: 擊球喊招式

擊中球那一刻 SHALL 在擊球者頭上（`scene.screenOf` 高度 2.1）跳出大字招式名（`#shotcall`，`src/game/shotcall.ts`），位置夾在畫面內：抽球（直線與斜線）抽球！、短球！、高球！、殺球！、反角！、逆反角！、後牆！、救球！；變化球優先顯示 切削！、假短球！、跳殺！、欺敵！；發球不喊。自己的字黃色、對手青色，並播放 `shout`（對手音量 0.6）。`#shotcall` 的 `data-side`（me／opp）、`data-shot`、`data-heavy` 同步這些值。

#### Scenario: 每種球路都喊出來

- **WHEN** 自己或對手擊出每一種球路
- **THEN** `#shotcall` 顯示對應招式名，對手顏色不同於自己（`e2e/guides.spec.ts`、`tests/shotcall.test.ts`）

#### Scenario: 殺球最有力

- **WHEN** 擊出殺球或跳殺
- **THEN** 字比抽球大、紅色（對手粉紅）、停留 980 ms（其他 760 ms），播放 `killShout`（`e2e/guides.spec.ts`）

#### Scenario: 打開畫面時收掉招式名

- **WHEN** 招式名還在畫面上時打開結算或其他畫面（`show`，`src/main.ts`）
- **THEN** `#shotcall` 立刻隱藏（`ShotCallout.clear`，`tests/shotcall.test.ts`；CrazyGames 版 `crazygames/wallrally/test/verify.mjs` 在桌機與手機結算畫面檢查）

### Requirement: 落點圈即時大小

落點圈半徑 SHALL 等於擊中那一刻的落點準度圈半徑（見「落點準度圈」），手指按住不動時每個 tick 依新的模擬狀態重算（`refreshAim`，`src/game/simple.ts`）：跑動中圈變大，停下來圈縮小。

#### Scenario: 停下來圈縮小

- **WHEN** 拉弓按住時球員從跑動停下
- **THEN** 下一個 tick 的落點圈半徑變小

### Requirement: 落點圈標出 tin 區

落點圈 SHALL 切成 2 環 × 16 格（`TIN_RINGS`、`TIN_SECTORS`，`src/game/aim.ts`），每格中心照模擬的散布方式各飛一次（`tinCells`）；球碰前牆時下緣不高於 tin（0.48 m）的格子 SHALL 畫成紅色，其餘為瞄準色。高度不另外夾住：低球加上大圈本來就可能打進 tin。

#### Scenario: 會打進 tin 的格子變紅

- **WHEN** 落點圈有一半的格子球會打進 tin
- **THEN** 這些格子畫成紅色，`guides().tin` 等於紅格數（`e2e/guides.spec.ts`）

### Requirement: 手感調整面板與擊球紀錄

網址帶 `?tune=1` 時 SHALL 在畫面掛上 `#tune-panel`（標題「手感調整」；觸控裝置 `pointer: coarse` 預設收合，點標題展開，其他裝置預設展開），每個 `PullTune` 欄位一條滑桿，拖動即存進 localStorage `wallrally.pulltune.v1`，重新整理後沿用；「重設」回到 `DEFAULT_TUNE`。每次簡單模式擊球 SHALL 記一筆到 localStorage `wallrally.pulllog.v1`（最多 500 筆，含拉的距離、速度、角度、預覽落點與實際結果），面板顯示筆數，「匯出紀錄 JSON」下載 `wallrally-pulls-<時間>.json`，「清除紀錄」清空。沒帶 `?tune=1` 時不掛面板。

#### Scenario: 調整後重新整理仍保留

- **WHEN** 開 `/?tune=1`，把「死區 px」滑桿改成 20 後重新整理
- **THEN** `#tune-panel` 仍在且死區顯示 20；按「匯出紀錄 JSON」會下載 `wallrally-pulls-*.json`（`e2e/simple.spec.ts`）

### Requirement: 簡單模式手感驗收

`npm run test:feel`（`tests/feel/simhuman.test.ts`）SHALL 讓模擬真人（`scripts/feel/simhuman.ts`）經由 `SimpleControls` 的點地與拉弓打簡單模式，每個情境 500 分，印出指標表並寫到 `tmp/feel/report.md` 與 `tmp/feel/landing.png`；任一門檻沒過時結束碼為 1。新手（反應 200–350 ms、角度 ±15°、速度與長度 ±20%）對簡單 AI SHALL 達到：回球率 ≥ 70%、每分平均拍數 ≥ 4、預覽落點與實際第一次落地點的誤差平均與 p90 都 < 0.3 m、玩家就緒時放開到第一次揮拍扣掉預拉緩衝 ≤ 1 tick，回合還在進行時就緒放開一定揮拍。落點超出預覽圈的距離平均與 p90 SHALL < 0.3 m，落點在準度圈內 SHALL ≥ 90%。老手（反應 150 ms、誤差減半）的回球率 SHALL 在六個種子合計比新手高至少 5 個百分點。`npm test` 不跑 `tests/feel/`。

#### Scenario: 新手對簡單 AI

- **WHEN** 執行 `npm run test:feel`
- **THEN** 新手對簡單 AI 的回球率 ≥ 70%、每分 ≥ 4 拍、落點超出預覽圈 < 0.3 m、放開到揮拍 ≤ 1 tick，老手回球率高出新手 ≥ 5 個百分點，指令結束碼為 0（`tests/feel/simhuman.test.ts`）

### Requirement: 站位、時機與牆球手感驗收

`npm run test:feel` 的模擬真人（新手與老手各三個種子）每次擊球 SHALL 用同一拍的狀態重播兩次（`replayContact`，`scripts/feel/replay.ts`）：一次站定、一次全速橫跑，站定的合法回球率 SHALL 比全速橫跑高至少 3 個百分點；時機誤差分成 0–0.25、0.25–0.6、0.6–1 三組時，回球率 SHALL 逐組下降。只打牆球（反角、逆反角、後牆球）時每種 SHALL 拉對 ≥ 90%、合法回球 ≥ 60%。報表另寫 `tmp/feel/footwork.md` 與 `tmp/feel/walls.md`。

#### Scenario: 站穩比跑動回得好

- **WHEN** 執行 `npm run test:feel`
- **THEN** 站穩回球率比跑動中高 ≥ 3 個百分點，時機誤差三組回球率逐組下降，三種牆球拉對 ≥ 90%、合法回球 ≥ 60%（`tests/feel/simhuman.test.ts`）

### Requirement: 簡單模式自動動作

簡單模式 SHALL 自動送出下列既有位元：擊球回合中，揮拍剩下的有效 tick 內球會進入正常擊球範圍時不送弓步與飛撲位元；只有弓步碰得到時送弓步位元；都碰不到時送弓步與飛撲位元，由模擬照距離決定弓步或飛撲；氣勢滿格時擊球帶變化位元；對手回合中，沒有移動目標且離對手 1.6 m 內時，每次對手擊球最多送一次弓步位元，由模擬做讓位。

#### Scenario: 正常範圍碰得到就不弓步

- **WHEN** 擊球回合中，揮拍有效期間球會進入正常擊球範圍
- **THEN** 不送弓步與飛撲位元；把玩家移到正常範圍碰不到的地方時，改送弓步位元（`tests/feel/feel.test.ts`）

#### Scenario: 擋在對手前面

- **WHEN** 對手回合中玩家沒有移動目標且站在離對手 1.6 m 內
- **THEN** 送出一次弓步位元，模擬讓玩家讓位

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

完美窗 SHALL 依球的位置縮小：離側牆 0.4 m 內乘 0.65，同時離前牆或後牆 1.2 m 內（角落）乘 0.5；體力低於 50 時再線性縮到體力 0 的 0.6 倍。

擊球後畫面 SHALL 顯示時機圈：半圓上的完美區、好區與實際擊球點，標示「完美！」「太早」或「太晚」。

#### Scenario: 窗口寬窄順序

- **WHEN** 比較中場的完美窗
- **THEN** kill < drop < boast < drive < lob

#### Scenario: 角落變窄

- **WHEN** 球貼側牆且在後牆角落
- **THEN** 完美窗為中場的 0.5 倍

### Requirement: 落點準度圈

每次擊球 SHALL 先算準度圈半徑（`spreadRadius`，`src/sim/accuracy.ts`），再用模擬的決定性亂數在圈內均勻取一點（`scatterIn`）當落點偏移（`tryHits`，`src/sim/match.ts`）：

半徑 = 0.08 m（`SPREAD_BASE`）×（1 + 時機 + 距離 + 伸展 + 手抖）× 控球係數 × 疲勞 × 跑動，夾在 0.06～1.3 m。

- 時機：`min(1, |offset|)² × 6`。
- 距離：`|擊球距離 / REACH − 0.65| × 1.2`。
- 伸展：飛撲 1.2、弓步 0.5、站著 0。
- 手抖：等級 0～3 × 1.2。
- 控球係數（`SPREAD_CONTROL`）：全能 1、力量 1.15、速度 1.05、控球 0.7。
- 疲勞：1 + 0.7 ×（1 − 體力 / 體力上限）。
- 跑動：1 + 擊球瞬間速度佔該打法極速的比例（`RUN_SPREAD` 1，極速時 2 倍）。

AI 用同一套規則。

#### Scenario: 站穩比跑動準

- **WHEN** 同一球員同樣時機擊球，一次站定、一次全速跑動
- **THEN** 跑動那次的準度圈半徑是站定的 2 倍（`tests/accuracy.test.ts`）

### Requirement: 落點偏移

反角與逆反角的偏移 SHALL 只取深度方向。偏移 SHALL 同時移動瞄準點，並讓前牆高度每公尺深度偏移改變 0.5 m（`SCATTER_HEIGHT`，`src/sim/shots.ts`）：落得短的球也打得低、更靠近 tin。高球與救球以外的球路，前牆目標高度 SHALL 先加 0.1 m（`AIM_CLEARANCE`），偏移再從這裡往下扣。`hit` 事件帶 `spread` 與 `scatter`。

#### Scenario: 落得短也打得低

- **WHEN** 偏移往前牆方向 1 m
- **THEN** 瞄準點前移 1 m，前牆高度降低 0.5 m

### Requirement: 後牆球

反角鍵加後退位元、且球在短線（`BACK_BOAST_FROM`）以後時 SHALL 打後牆球 `bwboast`：往後牆打，反彈後落到前牆約 1.5 m 高、場中央 5.4 m 深（`launchOffBackWall`，`src/sim/shots.ts`，水平速度 17 m/s）。完美窗 0.24，時機誤差高度 0.5／0.6。球在短線前則仍為側牆反角。

#### Scenario: 後場往身後拉

- **WHEN** 球在短線後，玩家往自己身後拉弓放開
- **THEN** 打出後牆球，球先碰後牆再碰前牆（`tests/back-wall.test.ts`）

### Requirement: 時機影響角度與力道

完美擊球 SHALL 只帶 25% 的時機誤差；其餘依誤差 `q` 移動前牆高度（每單位誤差太晚往下／太早往上，m）：serve 0.6／0.45、drive 與 cross 0.95／0.55、drop 0.6／0.5、lob 0.6／2.6、kill 0.45／0.6、boast 0.95／0.6、rboast 0.8／0.6、retrieve 0.6／0.8。力道 SHALL 在 `q < 0.18` 時為 1.05，否則為 `1 − 0.3q`，loose 再乘 0.9；loose 的球不帶下旋。

#### Scenario: 太晚擊球

- **WHEN** 在揮拍後段擊中球
- **THEN** 前牆高度比預定低

### Requirement: 回球變鬆

以下情況 SHALL 讓擊球品質降一級（perfect → good → loose）：弓步擊球、體力低於 15；飛撲擊球一律為 loose。擊球時跑動不降品質，改為放大準度圈（見「落點準度圈」）。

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

畫面 SHALL 顯示看得到的球拍、球的地面影子、球員觸及範圍圈，以及體力條與氣勢條；球可回擊且在範圍內時，範圍圈 SHALL 變色提示；氣勢足夠打最便宜的變化球時氣勢條變金色。體力條 SHALL 分三段色：50 以上綠色、低於 50 黃色、低於 20 紅色並閃爍（系統要求減少動態時不閃）；有對手時 SHALL 同時顯示對手體力條。

#### Scenario: 球進入觸及範圍

- **WHEN** 球可回擊且在玩家觸及範圍內
- **THEN** 觸及範圍圈變成提示色
