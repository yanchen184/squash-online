# 灰盒畫面

## Purpose

第 1 步的畫面是灰盒：three.js 簡單幾何球場與膠囊人，只為了讓人實際打打看、感受手感。正式美術與動畫由另一個 worker 依 animation-states 規格接手。畫面只讀模擬狀態，不改模擬。

## Requirements

### Requirement: 灰盒球場與膠囊人

畫面 SHALL 用 three.js 畫出地板、四面牆、所有界線、tin，球員為膠囊體並顯示球拍、球的地面影子與觸及範圍圈；球員上方 SHALL 顯示目前動畫狀態名稱，方便驗證狀態判定。

#### Scenario: 開啟遊戲

- **WHEN** 開啟 wallrally.yanchen.app
- **THEN** 看到灰盒球場與主選單，可選「對戰簡易 AI」或「發球機練習」

### Requirement: 鏡頭

鏡頭 SHALL 位於自己球員後上方，平滑跟隨自己球員的橫向位置。

#### Scenario: 球員移動

- **WHEN** 玩家往左移動
- **THEN** 鏡頭跟隨往左，仍看得到整面前牆

### Requirement: 版面尺寸

在 1440×900 下 SHALL 沒有捲軸；在 390 寬下 SHALL 沒有橫向捲軸，按鈕至少 44 px 高。手機觸控操作本步未做。

#### Scenario: 1440×900

- **WHEN** 在 1440×900 開啟主選單與比賽
- **THEN** 頁面沒有捲軸

#### Scenario: 390 寬

- **WHEN** 在 390 寬開啟主選單
- **THEN** 沒有橫向捲軸，按鈕至少 44 px 高
