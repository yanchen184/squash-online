# 手感回饋

## Purpose

讓玩家看得出球會落在哪、擊球時機好不好，並在擊球瞬間有短暫停頓與輕微鏡頭晃動。停頓與晃動可在設定「減少動態」關閉。判定與預測在 `src/game/feel.ts`，畫面在 `src/render/scene.ts`，觸發在 `src/main.ts`，揮拍與步法姿態在 `src/render/motion.ts`，特效在 `src/effects/`。

## Requirements

### Requirement: 落點預測與觸及圈

回合進行中且球尚未落地時，畫面 SHALL 在預測的第一個落地點顯示黃色圓圈；預測在每次擊球、碰牆、落地時以 `predictLanding` 重新積分球的軌跡。球員腳下 SHALL 顯示觸及範圍圈。

#### Scenario: 擊球後

- **WHEN** 任一方擊球
- **THEN** 落點圈移到這顆球預測的第一個落地點

### Requirement: 擊出的球顯示前牆點、落點圈與弧線

回合中每一拍擊出後，畫面 SHALL 用同一組畫法（`ShotGuide`，`src/render/guides.ts`）畫出這一拍的前牆接觸點、第一次落地的落點圈與飛行弧線，觀看者自己的球前牆點與落點圈為青色（`0x40e0ff`）、弧線白色，對手的球前牆點、落點圈與弧線都是橘色（`0xff6a13`），大小規則相同。落點圈圓心為瞄準落點、半徑等於擊球當下的準度圈半徑（`ball.strike.spread`）並標出 tin 格；前牆點與弧線照實際送出的球路（含落點偏移）算，弧線畫到第二次落地（`strikePreview`，`src/game/aim.ts`）。發球的圈固定半徑 0.2 m（`SERVE_RADIUS`）。畫面在球第二次落地、回合結束或下一拍擊出時更新或移除。

導引只從模擬狀態算（`ball.strike` 記下擊球點、偏移、品質、按鍵、準度圈半徑與散布），不用 `Math.random`，所以線上兩端由同一份狀態畫出同樣的對手落點，回滾修正後也一樣。

#### Scenario: 對手擊球

- **WHEN** 對手擊出非發球的一拍
- **THEN** 畫面出現橘色前牆點、橘色落點圈與橘色弧線，`guides().shot` 的 `wall` 為真、`mark` 與 `arcColor` 都是 `#ff6a13`；自己擊出時為 `#40e0ff` 與 `#ffffff`（`e2e/guides.spec.ts`）

#### Scenario: 落點落在圈內

- **WHEN** 電腦對打（種子 7）中任一拍擊出
- **THEN** 模擬的第一次落地點離圈心不超過半徑 + 0.05 m，且弧線經過該落地點；狀態經 JSON 往返後算出相同導引（`tests/strike-preview.test.ts`）

### Requirement: 擊球時機標籤

觀看者每次非發球的擊球 SHALL 顯示時機標籤：擊球偏移絕對值不超過 0.25 為「完美！」，偏負為「太早」，偏正為「太晚」。同一個字 SHALL 同時以大字出現在觀看者頭頂上方 0.9 秒並往上飄（`TimingLabel`，`src/render/guides.ts`）。

球朝觀看者飛來、輪到觀看者回擊時，地上 SHALL 以白色三角形標出第一個可擊球點（`predictIntercept`），對手擊球後 SHALL 畫出對手那一拍的落點圈（見「擊出的球顯示前牆點、落點圈與弧線」）。

#### Scenario: 甜蜜點擊球

- **WHEN** 擊球偏移為 0.1
- **THEN** 顯示「完美！」

### Requirement: 擊球停格基準

非發球的擊球 SHALL 暫停畫面推進數幀（60fps 幀）。基準幀數取 PixelFX act 第一個 hit 的 freeze 秒數 × 30 四捨五入，夾在 2～6（`STROKES`，`src/render/motion.ts`）：

| 揮拍型態 | PixelFX act | freeze (s) | 停格幀 |
|---|---|---|---|
| kill | melee/heavy-cleave | 0.20 | 6 |
| drive | melee/sword-slash | 0.14 | 4 |
| drop | melee/claw-swipe | 0.03 | 2 |
| lob | melee/spear-sweep | 0.12 | 4 |
| boast、rboast | melee/spin-slash | 0.12 | 4 |
| volley | melee/double-slash | 0.05 | 2 |
| overhead | moves/dash-strike | 0.17 | 5 |

#### Scenario: 普通的 drive

- **WHEN** 以 drive 擊球且時機為好
- **THEN** 停格 4 幀

### Requirement: 停格依時機調整

停格幀數 SHALL 在時機完美時 +1、失準時 -1、魚躍救球時 -1，結果夾在 2～6（`hitstopFrames`）。

#### Scenario: 完美的 kill

- **WHEN** 以 kill 擊球且時機為完美
- **THEN** 停格 6 幀

#### Scenario: 失準的 drop

- **WHEN** 以 drop 擊球且時機為失準
- **THEN** 停格 2 幀

### Requirement: 鏡頭晃動

重擊型態（kill、overhead）且時機不是失準時鏡頭 SHALL 晃動 0.06 m；其他擊球只在觀看者自己擊球時晃動 0.035 m；打到 tin 晃動 0.06 m；擦邊晃動 0.04 m。開啟「減少動態」時停格與晃動都 SHALL 關閉。

#### Scenario: 減少動態

- **WHEN** 設定開啟「減少動態」
- **THEN** 擊球不停頓，鏡頭不晃動

### Requirement: 自動鏡頭取景

比賽、練習與連線對戰時，比賽鏡頭 SHALL 以改變視角（FOV，`fovFor`）自動拉近拉遠，鏡頭位置不變（`src/render/autoCamera.ts`，由 `src/render/scene.ts:538` 的 `autoZoom` 套用）。取景點包含前牆四角、雙方球員、自己身邊的點地移動範圍、球與球影，縮放不得讓任何取景點超出畫面安全框（`framePoints`、`fitZoom`），直式時畫面底部扣掉控制列。構圖目標（`desiredZoom`）：雙方都在前場時拉近，有人退到後場（z ≥ 9 m）時回到 1，球升高（2.4 m 起、5 m 全額）時拉遠。看向點依球員與球的位置平滑偏移（`aimOffset`）。縮放以臨界阻尼彈簧逼近目標並限制每秒變化量（`ZoomRig`）。

#### Scenario: 縮放中點地移動

- **WHEN** 手機直式 390×844 比賽中縮放值不為 1 時點擊地板
- **THEN** 移動目標與點擊位置誤差小於 0.15 m（`e2e/camera.spec.ts`）

### Requirement: 擊球拉近

擊球、搶救、kill、得分時鏡頭 SHALL 短暫拉近再回到取景（`KICKS`：hit 0.35 s、save 0.45 s、kill 0.55 s 且幅度最大、point 0.6 s）。直式畫面縮放範圍 0.84–1.26；橫式（含桌機）0.88–1.14，拉近幅度與平移較小；系統要求減少動態時範圍、拉近幅度、變化速度與平移都減半以下（`zoomTuning`）。

#### Scenario: kill 拉近

- **WHEN** 打出 kill
- **THEN** 拉近幅度大於一般擊球，0.55 秒後回到取景縮放（`tests/render/auto-camera.test.ts`）

### Requirement: 自動鏡頭開關

設定與暫停選單 SHALL 有「自動鏡頭」開關（`autoCamera`，預設開，`src/game/settings.ts:42`），關閉時縮放固定為 1。鏡頭只影響本機畫面，不影響模擬與連線同步；點地判定（`floorAt`）與 `screenOf` 使用縮放後的比賽鏡頭。`window.__wallrally.camera()` 回報 `{ zoom, kick, on }`。

#### Scenario: 關閉自動鏡頭

- **WHEN** 在暫停選單關閉「自動鏡頭」
- **THEN** 縮放回到 1，重新載入後設定仍為關閉

### Requirement: 擊球特效

sim 事件 SHALL 在事件位置播放 PixelFX 特效（`EFFECTS`，`src/effects/catalog.ts`），每種一個模組：球拍 `impacts/hit-flash`（完美時改金色、線條較多）、前牆 `impacts/hit-spark`、側牆 `impacts/ricochet`、擦邊 `impacts/crit-hit`、tin `impacts/parry`、出界 `ui/exclamation`（紅色）。重擊型態且時機不是失準時加播 `impacts/blunt-hit` 與沿球速方向的速度線；擦邊也加速度線。特效為表現層，不影響模擬。

#### Scenario: 擦邊球

- **WHEN** 球打到側牆與地板交界（nick）
- **THEN** 播 `crit-hit` 特效與速度線

### Requirement: 揮拍型態的引拍

引拍 SHALL 依型態使用不同的引拍幅度（coil）與出手曲線指數（release，>1 慢拉快甩）。揮拍幀在接觸幀（5.5）之前依 `(swingT / 9)^release` 前進，之後線性走完 22 tick。

| 型態 | coil | release | 重擊 |
|---|---|---|---|
| kill | 1 | 1.9 | 是 |
| drive | 0.7 | 1.4 | 否 |
| drop | 0.3 | 0.8 | 否 |
| lob | 0.55 | 1 | 否 |
| boast、rboast | 0.65 | 1.2 | 否 |
| volley | 0.25 | 1 | 否 |
| overhead | 0.9 | 1.7 | 是 |

#### Scenario: kill 與 drop 的引拍

- **WHEN** 分別以 kill 與 drop 擊球
- **THEN** kill 的引拍幅度 1、慢拉快甩；drop 的引拍幅度 0.3、一路推出

### Requirement: 揮拍型態的收拍

收拍 SHALL 依型態使用不同的長度（follow，tick）、上撈高度（lift，m）、轉身（turn）與前傾（lean，rad，負值為後仰）。

| 型態 | follow | lift | turn | lean |
|---|---|---|---|---|
| kill | 18 | 0 | 0.25 | 0.32 |
| drive | 12 | 0.02 | 0.2 | 0.18 |
| drop | 6 | 0 | 0.08 | 0.1 |
| lob | 14 | 0.16 | 0.1 | -0.12 |
| boast、rboast | 14 | 0.03 | 0.55 | 0.12 |
| volley | 5 | 0 | 0.1 | 0.08 |
| overhead | 16 | 0.08 | 0.15 | 0.28 |

#### Scenario: lob 往上撈

- **WHEN** 以 lob 擊球
- **THEN** 收拍往上撈 0.16 m 並後仰

### Requirement: 收拍反映擊球品質

收拍長度 SHALL 乘上 `0.6 + 0.4 × 乾淨度`（完美 1、好 0.8、失準 0.45）與角色的 power 係數。乾淨度低於 0.6 時收拍加上晃動與往早／晚方向的歪斜；重擊且乾淨度 ≥ 0.8 時收拍有殘影。

#### Scenario: 好球與失準看得出差別

- **WHEN** 同一型態分別以完美與失準擊球
- **THEN** 失準的收拍較短、有晃動與歪斜，完美的沒有

### Requirement: 步法姿態

表現層 SHALL 依模擬狀態疊加步法姿態，不回寫模擬：

- split-step（`split`，14 tick）：往上跳最高 0.13 m，落地段壓低到 0.92。
- 起步加速：往移動方向前傾，最多 0.2 rad × 角色 speed 係數。
- 急停（`skid`）：往後仰 0.16 rad、壓低到 0.93。
- 回 T 小碎步（`clearT`）：每秒約 6 次、高 0.025 m 的彈跳。
- lunge（恢復 24 tick）：前 55% 維持壓低 14%、伸出 0.12 m，之後收回。
- 魚躍（恢復 60 tick）：前 18% 倒下（傾斜 1.1 rad、壓低 25%、滑出 0.35 m），維持到 60%，之後起身。
- 體力低於 50：動畫速度最多降 25%；站立與小碎步時以 0.8 Hz 呼吸（縱向 ±3%）並駝背；頭頂甩出淺藍色像素汗滴，體力越低越多，體力 0 時每秒 14 滴（減少動態時減半，`src/render/sweat.ts`）。
- 球快到時擺出準備姿勢（引拍第一張、壓低最多 5%）。

#### Scenario: 體力見底

- **WHEN** 球員體力為 0 且站著
- **THEN** 動畫速度為 75%，身體以 0.8 Hz 起伏

### Requirement: 角色打法係數

角色 SHALL 以 `STYLE_SCALES`（`src/game/characters.ts`）調整動作幅度，只影響表現層：

| 打法 | 角色 | power | speed | control |
|---|---|---|---|---|
| allround | 達達 | 1 | 1 | 0.5 |
| power | 小白 | 1.25 | 0.9 | 0.3 |
| speed | 包柏 | 0.9 | 1.3 | 0.5 |
| control | 吉米 | 0.85 | 1 | 1 |

power 放大引拍與收拍，speed 放大起步前傾與 lunge 伸展，control 減少失準時的晃動（`1 - control × 0.4`）。

#### Scenario: 力量型的 kill

- **WHEN** 小白以 kill 擊球
- **THEN** 引拍幅度為 1 × 1.25，收拍長度乘 1.25
