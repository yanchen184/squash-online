# 擊球手感：量測與調整

用模擬真人打簡單模式量手感；用手機上的 `?tune=1` 面板調數值、匯出真人擊球紀錄。

模擬真人（`scripts/feel/simhuman.ts`）→ `SimpleControls` 的拉弓 → sim → 指標表（`npm run test:feel`）

![手機上的手感調整面板](../images/feel/tune-panel-phone.png)

## 跑模擬量測

1. `npm run test:feel`
2. 指標表印在終端機，同時寫到 `tmp/feel/report.md`，落點圖寫到 `tmp/feel/landing.png`。
3. 有任一門檻沒過，指令結束碼為 1。

| 門檻（新手 vs 簡單 AI，500 分） | 值 |
|---|---|
| 回球率 | ≥ 70% |
| 每分平均拍數 | ≥ 4 |
| 預覽落點誤差 平均與 p90 | < 0.3 m |
| 放開到揮拍（扣掉預拉緩衝） | ≤ 1 frame |
| 老手回球率 − 新手回球率 | ≥ 5 個百分點 |

| 模擬玩家 | 反應 | 角度誤差 | 速度誤差 | 長度誤差 | 時機誤差 | 點地誤差 |
|---|---|---|---|---|---|---|
| 新手 `NOVICE_HUMAN` | 200–350 ms | ±15° | ±20% | ±20% | ±150 ms | ±0.3 m |
| 老手 `EXPERT_HUMAN` | 150 ms | ±7.5° | ±10% | ±10% | ±75 ms | ±0.15 m |

`npm test` 不跑 `tests/feel/`（量測約數分鐘）。

## 手機上調整手感

1. 手機開 `https://squash.yanchen.app/?tune=1`。
2. 右上角出現收合的「手感調整」，主選單照常可點。

   ![手機進場時面板收合](../images/feel/tune-collapsed-phone.png)

3. 進到比賽後點「手感調整」展開，拖滑桿即時生效，並存進 localStorage `wallrally.pulltune.v1`，重新整理後沿用。
4. 「重設」回到 `DEFAULT_TUNE`（`src/game/pulltune.ts`）。

| 滑桿 | `PullTune` 欄位 | 預設 |
|---|---|---|
| 死區 px | `deadPx` | 14 |
| 距離曲線 γ | `lengthGamma` | 0.8 |
| 中高度門檻 / 高球門檻 | `midLength` / `highLength` | 0.4 / 0.75 |
| 速度死區 R/s | `speedDead` | 0.6 |
| 速度曲線 k | `speedK` | 6 |
| 中速門檻 / 快速門檻 | `midPower` / `fastPower` | 0.42 / 0.72 |
| 吸附範圍 ° | `snapDeg` | 10 |
| 吸附強度・簡單 / 普通 / 困難 | `snap.easy` / `snap.normal` / `snap.hard` | 1 / 0.6 / 0.25 |
| 預拉緩衝 ms | `bufferMs` | 150 |

## 匯出真人擊球紀錄

1. 帶 `?tune=1` 打幾局簡單模式，每次放開拉弓記一筆到 localStorage `wallrally.pulllog.v1`（保留最後 500 筆）。
2. 面板顯示「擊球紀錄 N 筆」，按「匯出紀錄 JSON」下載 `wallrally-pulls-<時間>.json`。
3. 「清除紀錄」清空。

每筆欄位（`PullRecord`，`src/game/pulllog.ts`）：

| 欄位 | 內容 |
|---|---|
| `dx` `dy` `speed` `radius` | 拉的位移 px、放開時速度 px/s、拉弓半徑 px |
| `length` `power` | 換算後的高度、力道（0–1） |
| `angle` `snap` | 吸附後角度（0 = 正前方）、吸附強度 |
| `key` `bits` | 打出的球路與方向位元 |
| `waited` | 預拉緩衝等了幾個 tick |
| `result` | `perfect` / `good` / `loose`、`whiff`（揮空）、`dropped`（沒揮拍） |
| `preview` `landing` | 放開時的預覽落點、實際第一次落地點（m） |

同一台瀏覽器才看得到紀錄；不帶 `?tune=1` 也會記，但只有面板能匯出。
