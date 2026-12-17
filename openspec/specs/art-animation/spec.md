# art-animation Specification

## Purpose

美術動畫模組：給定球員狀態、朝向、移動速度與進入狀態後的秒數，回傳 sprite sheet 中要畫的那一幀。實作在 `src/art/animation.ts`，幀表由 `art-src/process_players.py` 產生於 `assets/art/players/<player>.json`。

## Requirements

### Requirement: 狀態與朝向集合

動畫模組 SHALL 支援 10 種球員狀態 `idle`、`run`、`shuffle`、`swing_fore`、`swing_back`、`lunge`、`dive`、`serve`、`celebrate`、`dejected`，以及 4 種朝向 `back`、`front`、`left`、`right`。

#### Scenario: 每個狀態與朝向都有幀

- **WHEN** 讀取任一球員的幀表
- **THEN** 10 種狀態都存在，且每種狀態的每個朝向不是 `frames` 個幀矩形就是 0 個（尚未繪製）

#### Scenario: Kai 完整、Mira 至少有 idle

- **WHEN** 讀取 `kai.json` 與 `mira.json`
- **THEN** Kai 每種狀態的每個朝向都有 8 個幀矩形；Mira 的 `idle` 四個朝向都有 8 個幀矩形

#### Scenario: 未知狀態被拒絕

- **WHEN** 以不在集合內的 `state` 或 `facing` 呼叫 `selectFrame`
- **THEN** 丟出錯誤，不回傳任何幀

### Requirement: 幀數下限

每張 sheet SHALL 為 8 欄 × 4 朝向列；揮拍（`swing_fore`、`swing_back`）SHALL 至少 6 幀，跑步（`run`）SHALL 至少 8 幀。

#### Scenario: 揮拍與跑步幀數

- **WHEN** 讀取 `swing_fore`、`swing_back`、`run` 的幀表
- **THEN** 揮拍 `frames` ≥ 6，跑步 `frames` ≥ 8

### Requirement: 依時間選幀

`selectFrame(table, {state, facing, speed, t})` SHALL 以 `floor(t × fps × rate)` 算出原始幀號；循環狀態取餘數，一次性狀態停在最後一幀並回報 `finished = true`。`t` 非有限值或為負時 SHALL 視為 0。

#### Scenario: 循環狀態回繞

- **WHEN** `idle`（8 幀、8 fps）在 `t = 1.0` 秒
- **THEN** 回傳第 0 幀，`finished` 為 false

#### Scenario: 一次性狀態停在最後一幀

- **WHEN** `swing_fore`（8 幀、16 fps）在 `t = 2.0` 秒
- **THEN** 回傳第 7 幀，`finished` 為 true

#### Scenario: 非法時間

- **WHEN** `t` 為 `NaN` 或負數
- **THEN** 回傳第 0 幀

### Requirement: 速度調整播放速率

`run` 與 `shuffle` 的播放速率 SHALL 為 `|speed| / 參考速度`（run 5 m/s、shuffle 2.5 m/s），並夾在 0.5 到 1.6 之間；其他狀態速率固定為 1。

#### Scenario: 慢跑放慢

- **WHEN** `run` 的 `speed = 1`
- **THEN** 播放速率為 0.5

#### Scenario: 揮拍不受速度影響

- **WHEN** `swing_back` 的 `speed = 10`
- **THEN** 播放速率為 1

### Requirement: 回傳可直接繪製的矩形

回傳值 SHALL 包含 sheet 檔名、幀號、該幀在 sheet 中的像素矩形 `{x, y, w, h}` 與 sheet 寬高，呼叫端不需再查表即可設定貼圖 UV。

#### Scenario: 矩形落在 sheet 內

- **WHEN** 對任一狀態、朝向、幀號呼叫 `selectFrame`
- **THEN** `rect.x + rect.w ≤ sheetWidth` 且 `rect.y + rect.h ≤ sheetHeight`

### Requirement: 依移動方向決定朝向

`facingFromDirection(dx, dz, fallback)` SHALL 以鏡頭座標判斷朝向：水平分量較大時 `dx > 0` 為 `right`、否則 `left`；深度分量較大時 `dz < 0`（往前牆）為 `back`、否則 `front`；位移小於 0.001 時回傳 `fallback`。

#### Scenario: 往前牆跑

- **WHEN** `dx = 0.2, dz = -1`
- **THEN** 回傳 `back`

#### Scenario: 靜止

- **WHEN** `dx = 0, dz = 0, fallback = 'front'`
- **THEN** 回傳 `front`

### Requirement: 素材格式

球員 sheet 與球場素材 SHALL 為保留透明度的 WebP（quality 88、method 6），每張 sheet 附 JSON 幀表，記錄檔名、幀數、fps、是否循環、寬高、位元組數與每幀矩形。

#### Scenario: 幀表與檔案一致

- **WHEN** 讀取幀表記錄的 `width`、`height`、`bytes`
- **THEN** 與實際 WebP 檔的尺寸與大小相同
