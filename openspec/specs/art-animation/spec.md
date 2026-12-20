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

`run` 與 `shuffle` 的播放速率 SHALL 為 `|speed| / 參考速度`（run 2.5 m/s、shuffle 1 m/s），並夾在 0.3 到 1.6 之間；其他狀態速率固定為 1。參考速度取自像素角色右向幀著地腳每輪後移的距離，讓腳步與移動速度一致。

#### Scenario: 慢跑放慢

- **WHEN** `run` 的 `speed = 0.5`
- **THEN** 播放速率為 0.3

#### Scenario: 極速跑步不滑步

- **WHEN** `run` 的 `speed` 介於跑步門檻 1.6 m/s 與極速 3.7 m/s 之間
- **THEN** 播放速率等於 `speed / 2.5`，不被上下限截斷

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

### Requirement: 像素角色幀對齊

四位像素角色（baobo、dada、jimmy、xiaobai）的每一幀 SHALL 經 `scripts/art/anim_normalize.py` 對齊：身體不透明像素 x 中位數等於該朝向 idle 的中位數；最低一列貼在錨點腳底列（celebrate 的跳躍幀只往上修）；不透明像素數平方根與同狀態同朝向中位數相比超出 0.86～1.16 的幀，以最近鄰縮放回中位數大小，縮放與平移都不裁切內容。`left` 為 `right` 鏡像的狀態，對齊後重新鏡像。四位角色的十個狀態都已整組對齊（見下兩條），列在 `GROUP_ALIGNED`，`anim_normalize.py` 跳過這些狀態。腳本可重跑，第二次不再修改任何幀；`scripts/art/anim_audit.py` 量測身體漂移、大小偏差、腳底與頭部跳動。

#### Scenario: 重跑不再修改

- **WHEN** 對齊後再執行 `python scripts/art/anim_normalize.py --dry-run`
- **THEN** 每位角色都是 0 幀有修正

### Requirement: 包柏跑步與飛撲整組對齊

baobo 的 `run`、`dive` SHALL 以手繪幀為底（`art-src/mannequin/rebase.py`），四個朝向都有幀，`left` 的球拍在右手；由 `art-src/mannequin/post.py` 整組對齊：每個朝向腳底列一致、頭部 x 全距 ≤ 1 原生像素、整組身體 x 中位數的中位數等於 idle 參考 x。

#### Scenario: 頭部不左右晃

- **WHEN** 以 `art-src/mannequin/measure.py` 量 baobo `run` 或 `dive` 任一朝向
- **THEN** 頭部 x 全距 ≤ 1 原生像素，每幀最低列都是第 77 列

### Requirement: 角色動作整組穩定化

baobo（`run`、`dive` 除外）、dada、jimmy、xiaobai 的每個狀態 SHALL 由 `art-src/mannequin/stabilize.py` 處理：jimmy `celebrate` 的 `left`、`right` 兩列互換；`left` 列中與 `right` 鏡像相似度 ≥ 0.9 的幀（沒有 `left` 列的 baobo 則全部 `left` 幀）由 `right` 鏡像產生，球拍移到身體後方並上移 1 像素（球拍碰到最低列時不上移），偵測不到球拍的幀保留純鏡像；頭部 x 全距超過 1 原生像素的狀態，逐朝向把每幀頭部 x 平移到同一欄，目標欄取讓身體 x 中位數的中位數接近 idle 參考 x、且所有幀平移後都不裁切的值；垂直位置不動。xiaobai `dive` 的 `back`、`front` 兩列因手臂張開寬度受不裁切限制，頭部全距未達 1 像素。

#### Scenario: 頭部全距與腳底

- **WHEN** 以 `python art-src/mannequin/audit_chars.py` 量 stabilize.py 處理過的狀態（xiaobai `dive` 的 `back`、`front` 除外）
- **THEN** 每個朝向頭部 x 全距 ≤ 1 原生像素，每幀最低列都是第 77 列

### Requirement: 素材格式

球員 sheet 與球場素材 SHALL 為保留透明度的 WebP（quality 88、method 6），每張 sheet 附 JSON 幀表，記錄檔名、幀數、fps、是否循環、寬高、位元組數與每幀矩形。

#### Scenario: 幀表與檔案一致

- **WHEN** 讀取幀表記錄的 `width`、`height`、`bytes`
- **THEN** 與實際 WebP 檔的尺寸與大小相同
