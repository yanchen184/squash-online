# 線上 1v1 與大廳登入

## Purpose

兩位大廳帳號玩家用 4 碼房號線上對打三局兩勝。登入走 game.yanchen.app 大廳的一次性票證；伺服器是 Cloudflare Worker 加 Durable Object（`worker/`），以固定 tick 跑與單機相同的確定性模擬（`src/net/room.ts`）。客戶端只送輸入，自己的球員做預測、對手做平滑（`src/online/session.ts`）。畫面流程在 `src/online/controller.ts` 與 `src/main.ts`。

## Requirements

### Requirement: 大廳登入

線上對戰 SHALL 需要大廳帳號；未登入時線上頁只顯示「登入大廳」連結，連到大廳 SDK 的 `loginUrl`，登入後回到 `/?online=1`（或原本的 `?room=房號`）。單機對 AI、練習、教學 SHALL 不需登入，也不載入大廳 SDK。

#### Scenario: 未登入進線上模式

- **WHEN** 未登入的玩家在主選單點「線上對戰」
- **THEN** 線上頁顯示「線上對戰需要大廳帳號」與登入連結，不顯示建立房間與加入

#### Scenario: 單機不需登入

- **WHEN** 未登入的玩家點「對戰 AI」並選難度
- **THEN** 比賽直接開始

### Requirement: 一次性票證

每次建房與每次 WebSocket 連線（含重連）SHALL 向大廳取一張新的 ES256 票證。Worker SHALL 用大廳 `/.well-known/jwks.json` 驗簽，檢查簽發者等於 `LOBBY_ORIGIN`、受眾等於 `squash-online`，並由 TicketLedger Durable Object 記錄 jti，同一張票證第二次使用 SHALL 被拒。大廳只發票證給 games.json 登記在 `origins` 的來源。

#### Scenario: 重放票證

- **WHEN** 同一張票證被送第二次
- **THEN** Worker 拒絕，回 401 或以 4001 關閉連線

### Requirement: 房號對戰

已登入玩家 SHALL 可建立房間取得 4 碼房號（網址改成 `?room=房號`），另一人輸入房號（大小寫皆可）加入。房間頁顯示雙方名稱與準備狀態；雙方都按「準備」後開始三局兩勝。建房者是座位 0，加入者是座位 1。

#### Scenario: 開房加入

- **WHEN** 玩家 A 建房取得房號，玩家 B 輸入房號加入，雙方按準備
- **THEN** 雙方畫面同時進入比賽，鏡頭都在自己這一側的後牆後方，比分以「你 N : M 對手名稱」顯示

#### Scenario: 房號格式錯誤

- **WHEN** 輸入的房號不是 4 碼英數字
- **THEN** 顯示「房號是 4 碼英數字」，不送出連線

### Requirement: 伺服器權威

Durable Object SHALL 以 60 Hz 乘上 `SPEED` 變數（1–16，正式站為 1）推進模擬，每 2 tick 廣播一次狀態；勝負與比分以伺服器為準。線上比賽中 SHALL 不能暫停，Esc 與視窗失焦不影響比賽。比賽結束後客戶端 SHALL 停止預測，畫面停在伺服器的最終狀態（`src/net/prediction.ts`）。

#### Scenario: 失焦不暫停

- **WHEN** 線上比賽中切到別的視窗
- **THEN** 比賽繼續，不出現暫停選單

#### Scenario: 結束後兩邊一致

- **WHEN** 伺服器判定比賽結束，兩位玩家仍按著方向鍵
- **THEN** 兩邊顯示的球員位置與體力都等於伺服器最終狀態，不再往前推進

### Requirement: 延遲顯示

線上比賽中 HUD SHALL 顯示「延遲 N ms」，N 是每 2 秒一次 ping 的往返時間；未滿 80 ms 綠色、未滿 160 ms 黃色、其餘紅色。

#### Scenario: 開打後顯示延遲

- **WHEN** 線上比賽開始
- **THEN** HUD 右上出現「延遲 N ms」

### Requirement: 斷線重連

任一方斷線時伺服器 SHALL 暫停比賽，另一方看到「對手斷線，比賽暫停」與倒數秒數；斷線方每秒自動重連，30 秒內重連 SHALL 回到同一座位繼續。超過 30 秒未回 SHALL 判斷線方棄權，另一方獲勝。

#### Scenario: 30 秒內重連

- **WHEN** 一方網路中斷後 30 秒內恢復
- **THEN** 回到原座位，比賽從暫停處繼續，對手的斷線提示消失

#### Scenario: 逾時未回

- **WHEN** 一方斷線超過 30 秒
- **THEN** 比賽結束，另一方結算顯示「你贏了．對手棄權」

### Requirement: 依觀看者結算

比賽結束 SHALL 由伺服器的結果決定結算：贏的一方標題「你贏了」，輸的一方「你輸了」；局數從自己的角度顯示（例如一方「2 : 1」、另一方「1 : 2」）。線上結算不顯示球路統計。雙方都按「再來一場」SHALL 回到房間頁重新準備；「回選單」離開房間。

#### Scenario: 三局兩勝結束

- **WHEN** 座位 0 以 2 : 1 贏下比賽
- **THEN** 座位 0 看到「你贏了」「局數 2 : 1」，座位 1 看到「你輸了」「局數 1 : 2」
