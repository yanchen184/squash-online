# CrazyGames 版

## Purpose

定義 `npm run build:crazygames`（Vite mode `crazygames`）產出的 CrazyGames 版本：英文介面、單人生涯巡迴賽、CrazyGames SDK 廣告與存檔。平台判斷在 `src/platform/index.ts` 的 `IS_CRAZYGAMES`；生涯程式在 `src/career/`，只在 CrazyGames 版以動態 import 載入。網頁版（`npm run build`）行為不變。

## Requirements

### Requirement: 建置分離

`npm run build:crazygames` SHALL 輸出到 `dist-crazygames/`，所有資源用相對路徑，唯一外部網址是 CrazyGames SDK。網頁版 `npm run build` MUST NOT 含生涯程式與 `CGBridge`。`npm run pack:crazygames` SHALL 打包成 `crazygames/wallrally/wallrally-crazygames.zip`。

#### Scenario: 網頁版不含 CrazyGames 程式

- **WHEN** 執行 `npm run build`
- **THEN** 產出的 JS 不含 `wallrally.cg.progress` 與 `CGBridge` 字串

#### Scenario: 封包符合平台上限

- **WHEN** 執行 `npm run pack:crazygames`
- **THEN** zip 根目錄有 `index.html`，檔案數 ≤ 1500、解壓後 ≤ 250 MB

### Requirement: 無登入、直接開打

CrazyGames 版 SHALL 移除大廳登入與線上入口，訪客從主選單按一次「Play」即開始比賽。操作說明在比賽中以 `#cg-hint` 顯示，可按「Got it」跳過，第一次回擊（不含發球）後自動收起；發球逾時自動發球不會收起提示。

#### Scenario: 一次點擊進比賽

- **WHEN** 新玩家在主選單按 Play
- **THEN** SDK 收到 gameplay start，畫面進入比賽

### Requirement: 英文介面

CrazyGames 版 SHALL 依瀏覽器語言選語系，沒有對應語系時用英文；英文模式下畫面文字 MUST NOT 含中日韓字元或全形符號。翻譯表在 `src/i18n/en.ts`，以中文原文為 key。

#### Scenario: 結算畫面全英文

- **WHEN** 英文模式打完一場
- **THEN** 結算畫面含「+N XP」，且無中日韓字元與全形符號

### Requirement: 生涯巡迴賽

CrazyGames 版主入口 SHALL 為單人巡迴賽：三個巡迴（Club Circuit、City Open、Glass Masters）各 4 站，難度遞增；每站依勝負與比分給 0–3 星，總計 36 星。過站解鎖角色（club-2 包柏、club-4 吉米、city-4 小白），起始角色為達達。比賽給經驗值並升級；每日目標與連續登入天數另給經驗。進度存在 SDK Data 模組，不可用時存 localStorage，key 為 `wallrally.cg.progress.v1`。

#### Scenario: 重新整理後進度保留

- **WHEN** 打完一站後重新載入頁面
- **THEN** 等級、星數與過站紀錄與重新載入前相同

### Requirement: 球拍皮膚

CrazyGames 版 SHALL 提供 6 款球拍皮膚加標準拍（`src/career/rackets.ts`）：餘燼（贏 club-3）、潮汐（6 星）、霓虹（贏 city-2）、櫻舞（15 星）、霜晶（贏 glass-1）、北極光（27 星）。玩家在選角畫面的球拍列（`#racket-pick`）換上已解鎖的皮膚，未解鎖的不能選；選擇存在進度裡（`racket` 欄位），存檔裡的皮膚未解鎖或不存在時退回標準拍。換上的皮膚改變玩家一側的揮拍殘影色與擊球閃光色盤。結算畫面在巡迴賽站後顯示總星數（★ n／36）與球拍預告卡（`data-testid="racket-teaser"`）：剛解鎖時寫「新球拍」，否則寫下一把球拍與還差幾顆星或要贏哪一站。球拍列與預告卡的圖是 `assets/rackets/<id>.webp`（`src/career/racketUi.ts` 以 `import.meta.glob` 取得網址，`<img loading="lazy">`），缺圖時顯示該皮膚色的圓點；未解鎖的球拍圖為灰階，預告卡的圖為原色。網頁正式版不載入這些程式。

#### Scenario: 結算顯示下一把球拍

- **WHEN** 新存檔贏下 club-1
- **THEN** 結算畫面顯示總星數，預告卡寫下一把是 Ember、條件是贏 Club Circuit 第 3 站

#### Scenario: 鎖住的球拍不能換

- **WHEN** 在選角畫面點一把未解鎖的球拍
- **THEN** 使用中的球拍不變

### Requirement: 廣告節奏

廣告 SHALL 只走 CrazyGames SDK，節奏由 `src/platform/adpolicy.ts` 的 `AdPolicy` 決定：插頁廣告只在離開結算畫面時播，距上一支廣告（任何種類）結束 MUST 滿 180 秒；獎勵廣告只在「輸掉一局後重打該分」與「勝場經驗加倍」兩處提供，每場每種最多一次，距上一支廣告結束 MUST 滿 60 秒。廣告播放時遊戲暫停、聲音靜音、畫面不可操作。

#### Scenario: 三分鐘內不播插頁

- **WHEN** 上一支廣告結束不到 180 秒就離開結算畫面
- **THEN** 不請求插頁廣告

#### Scenario: 滿三分鐘播插頁

- **WHEN** 上一支廣告結束滿 180 秒後從結算畫面回主選單
- **THEN** 請求插頁廣告，播放期間遊戲暫停且聲音靜音

### Requirement: SDK 生命週期與靜音

CrazyGames 版 SHALL 在載入時送 loading start／stop，比賽開始送 gameplay start、離開比賽送 gameplay stop；SDK 的 `muteAudio` 設定 MUST 優先於遊戲內音量。手機判斷用 SDK 回報的裝置類型。

#### Scenario: SDK 要求靜音

- **WHEN** SDK 設定 `muteAudio` 為 true
- **THEN** 遊戲的 AudioContext 為 suspended，比賽中沒有聲音
