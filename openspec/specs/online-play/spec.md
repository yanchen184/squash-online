# 線上 1v1 與大廳登入（第 2 步，尚未實作）

## Purpose

第 2 步才做、目前尚未上線的需求：由 game.yanchen.app 大廳登入，用 4 碼房號開房對戰，伺服器權威 60 Hz。本步（第 1 步：規格＋物理規則引擎＋灰盒）不交付這份規格的任何功能；repo 內已有的 `worker/`、`src/net/`、`src/online/` 程式碼尚未接上畫面，也未部署。

## Requirements

### Requirement: 大廳登入（第 2 步，尚未實作）

線上模式 SHALL 使用大廳發的一次性票證登入，Worker 只接受已登記來源的 CORS 請求。

#### Scenario: 未登入進線上模式

- **WHEN** 未登入的玩家選線上對戰
- **THEN** 導向大廳登入頁，登入後回到遊戲

### Requirement: 房號對戰（第 2 步，尚未實作）

玩家 SHALL 可建立 4 碼房號，另一人輸入房號加入，雙方準備後開始；伺服器以 Cloudflare Durable Object 固定 60 Hz 推進模擬，客戶端預測與內插。

#### Scenario: 開房加入

- **WHEN** 玩家 A 建房取得房號，玩家 B 輸入房號並雙方按準備
- **THEN** 比賽開始，雙方結算標題各自依觀看者顯示

### Requirement: 斷線重連（第 2 步，尚未實作）

斷線 15 秒內重連 SHALL 繼續比賽；超過 15 秒 SHALL 判斷線方輸。

#### Scenario: 逾時未回

- **WHEN** 一方斷線超過 15 秒
- **THEN** 比賽結束，另一方獲勝
