# 手感回饋

## Purpose

讓玩家看得出球會落在哪、擊球時機好不好，並在擊球瞬間有短暫停頓與輕微鏡頭晃動。停頓與晃動可在設定「減少動態」關閉。判定與預測在 `src/game/feel.ts`，畫面在 `src/render/scene.ts`，觸發在 `src/main.ts`。

## Requirements

### Requirement: 落點預測與觸及圈

回合進行中且球尚未落地時，畫面 SHALL 在預測的第一個落地點顯示黃色圓圈；預測在每次擊球、碰牆、落地時以 `predictLanding` 重新積分球的軌跡。球員腳下 SHALL 顯示觸及範圍圈。

#### Scenario: 擊球後

- **WHEN** 任一方擊球
- **THEN** 落點圈移到這顆球預測的第一個落地點

### Requirement: 擊球時機標籤

觀看者每次非發球的擊球 SHALL 顯示時機標籤：擊球偏移絕對值不超過 0.25 為「完美！」，偏負為「太早」，偏正為「太晚」。

#### Scenario: 甜蜜點擊球

- **WHEN** 擊球偏移為 0.1
- **THEN** 顯示「完美！」

### Requirement: 擊球停頓與鏡頭晃動

觀看者擊球時 SHALL 暫停模擬推進 70 ms 並輕微晃動鏡頭；打到 tin 時晃動稍大。開啟「減少動態」時兩者都 SHALL 關閉。

#### Scenario: 減少動態

- **WHEN** 設定開啟「減少動態」
- **THEN** 擊球不停頓，鏡頭不晃動
