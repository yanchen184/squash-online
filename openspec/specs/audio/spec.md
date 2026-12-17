# 音效

## Purpose

所有音效在瀏覽器以 WebAudio 即時合成（振盪器與白噪音加濾波），不使用任何音效檔或第三方素材，因此沒有授權問題。實作在 `src/audio/sfx.ts`。

## Requirements

### Requirement: 七種音效

遊戲 SHALL 有擊球、碰牆、落地、tin、得分、裁判判定、觀眾聲七種音效，分別在 `hit`、`wall`、`floor`、`tin`、`rallyEnd`、`decision` 事件時播放；回合達 6 拍以上得分、或一局／整場結束時加播觀眾聲。同一音效兩次播放至少間隔 30 ms。

#### Scenario: 長回合得分

- **WHEN** 一個 8 拍的回合結束
- **THEN** 播放得分音效與觀眾聲

### Requirement: 音量與靜音

設定頁 SHALL 提供音量滑桿（0–100）與靜音開關，存在 localStorage（`wallrally.settings.v1`），重新整理後保留；音訊在第一次點擊後才建立。

#### Scenario: 靜音

- **WHEN** 開啟靜音
- **THEN** 不播放任何音效，重新整理後仍為靜音
