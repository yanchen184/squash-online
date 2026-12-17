# 音效

## Purpose

所有音效在瀏覽器以 WebAudio 即時合成（振盪器與白噪音加濾波），不使用任何音效檔或第三方素材，因此沒有授權問題。實作在 `src/audio/sfx.ts`、`src/audio/music.ts`。

## Requirements

### Requirement: 七種音效

遊戲 SHALL 有擊球、碰牆、落地、tin、得分、裁判判定、觀眾聲七種音效，分別在 `hit`、`wall`、`floor`、`tin`、`rallyEnd`、`decision` 事件時播放；回合達 6 拍以上得分、或一局／整場結束時加播觀眾聲。同一音效兩次播放至少間隔 30 ms。

#### Scenario: 長回合得分

- **WHEN** 一個 8 拍的回合結束
- **THEN** 播放得分音效與觀眾聲

### Requirement: 背景音樂

遊戲 SHALL 有執行時合成的背景音樂：96 BPM、四和弦循環（Am、F、C、G），以 100 ms 排程器提前 0.3 秒排音符。音訊建立後，音樂開關開啟且主音量大於 0 時 SHALL 持續播放；關閉音樂或音量調到 0 時停止。

#### Scenario: 關閉音樂

- **WHEN** 音樂播放中，在設定頁關閉「音樂」
- **THEN** 音樂停止，音效照常播放

### Requirement: 音量平衡

音效與音樂 SHALL 走兩條分開的音量匯流排：音效 `SFX_BUS` 為 1，音樂 `MUSIC_BUS` 為 0.32，再經主音量。響度依序 SHALL 為擊球大於碰牆大於落地；得分、判定、觀眾聲不超過擊球的 0.7；一小節音樂乘上 `MUSIC_BUS` 後小於擊球。

#### Scenario: 音樂不蓋過擊球

- **WHEN** 音樂與擊球同時播放
- **THEN** 擊球聲比一小節音樂響

### Requirement: 音量、音效與音樂開關

設定頁 SHALL 提供主音量滑桿（0–100）與「音效」「音樂」兩個開關，存在 localStorage（`wallrally.settings.v1`），重新整理後保留；音訊在第一次點擊或觸控後才建立。舊版只存 `muted` 的設定 SHALL 轉成音效與音樂都關閉。

#### Scenario: 只關音樂

- **WHEN** 關閉音樂、保留音效
- **THEN** 比賽中有擊球聲、沒有背景音樂，重新整理後仍是這個設定

#### Scenario: 舊設定

- **WHEN** localStorage 裡是 `{"muted":true}`
- **THEN** 音效與音樂都關閉
