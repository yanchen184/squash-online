# HANDOVER：WallRally CrazyGames 第二輪（插畫封面＋球拍皮膚）

- task：`task_fd7f1f08d9de`／dispatch：`ctx_4f7a3ebbe9d1`
- 分支：`yanchen184/feat-wallrally-crazygames-cover`（已 push），main 在 `8e1f539`
- 交接原因：worker token 到預算（2026-12-22 量到 33,420,036）

## 已完成

| 項目 | 狀態 | 位置 |
|---|---|---|
| 6 款球拍皮膚＋標準拍、解鎖條件、選角換皮、結算總星數與下一把預告 | commit `fe2ed94` | `src/career/rackets.ts`、`racketUi.ts`、`progress.ts`、`controller.ts` |
| 球拍卡圖 7 張（webp 256×256，17–24 KB，lazy） | 本次 WIP commit | `assets/rackets/*.webp`；工具 `crazygames/tools/make_racket_card.py` |
| 封面三尺寸（程式合成，只用遊戲內 sprite＋實機畫面） | 本次 WIP commit，三張已用眼睛檢查 | `crazygames/wallrally/covers/`；工具 `crazygames/tools/make_key_art.py`，指令：`python crazygames/tools/make_key_art.py <cover-shot 截圖>` |
| 結算預告卡圖改原色（鎖住的卡片仍灰階） | 本次 WIP commit | `src/style.css:347` |
| listing.md 封面說明、Art sources 表 | 本次 WIP commit | `crazygames/wallrally/listing.md` |
| openspec 球拍卡圖說明 | 本次 WIP commit，validate 23 passed | `openspec/specs/crazygames/spec.md` |
| 打包 | 89 files、7.7 MB unpacked、6.9 MB zipped | `crazygames/wallrally/wallrally-crazygames.zip` |
| typecheck、`npm test` | 過（45 files、436 passed、1 skipped） | |

## 卡住的地方：Chromium verify 截圖逾時

- Edge（`CG_CHANNEL=msedge`）在 style.css 改動前的 build 跑過 47/47。
- Chromium（swiftshader）在 midgame 廣告後的截圖逾時：一次卡在 09-midgame-ad 的「waiting for fonts」，`cg-harness.mjs` 加了 `document.fonts.ready` 等待後改卡在 10-menu-after，log 顯示 `fonts loaded` 之後擷取本身 30 秒逾時。
- 同一流程在截圖前多等 1.5 秒的那次 47/47 全過。四次跑一次過。
- 探針 `crazygames/wallrally/test/_probe.mjs`（未 commit，量 midgame 後的 rAF 間隔、截圖上限 120 秒）結果見下。

- 探針那次在 09-midgame-ad（廣告播放中）就逾時，log 同樣是 `fonts loaded` 之後擷取 30 秒逾時，沒走到量 rAF 的步驟；探針檔已刪。
- 目前觀察：逾時都發生在 midgame 廣告播放中或剛結束時的 Chromium 擷取步驟，位置不固定；Edge 沒出現過。下一步建議先查廣告期間 `hold(true)` 是否停掉 render loop，以及 headless Chromium 在沒有新幀時的擷取行為（例如截圖前 `page.evaluate` 觸發一次 rAF，或改用 CDP `Page.captureScreenshot` 加 `fromSurface`）。

## 剩下步驟

1. 依探針結果修 Chromium 截圖逾時，Chromium 與 Edge verify 都要全過（`node crazygames/wallrally/test/verify.mjs`、`CG_CHANNEL=msedge node ...`；每次約 6 分鐘，兩個不要同時跑），刪掉 `_probe.mjs`。
2. 看 `test/18-racket-pick.png`、`05-result.png`、`14b-phone-racket-pick.png`、`17-phone-result.png` 確認卡圖顯示。
3. listing.md 第 8 行 Upload 數字改成 89 個檔、7.7 MB，首次下載以 `test/summary.json` 的 `initialDownload.gameBytes` 為準。
4. 刪掉本檔、commit、push、`gh pr create`（結尾附 🤖 行）→ 合併 → `npm run deploy`。
5. `curl https://squash.yanchen.app/version.txt`、`https://wallrally.yanchen.app/version.txt` 讀回 main commit；`gh pr list --state open` 為 0。
6. 送 worker_done。

## 要寫進回報、需尊上決定的美術事項

- 封面是程式合成主視覺，不是 Codex 插畫（Codex 額度到 2026-12-27 10:35 才恢復，本機 ComfyUI 只有 SD1.5 畫不出球拍）。建議：先用此版上架，12/27 後再決定要不要換 Codex 插畫版。
- Aurora、Classic 卡圖是從 Ember 原圖用程式重新上色。
- 場上 sprite 的拍框不換色，皮膚只改揮拍殘影與擊球閃光色。
- 網頁正式版 `dist/` 會多產出球拍 chunk 與 7 張 webp，但球拍程式只在 `IS_CRAZYGAMES` 時動態載入，網頁版不會請求它們。
- verify 的雙倍 XP 檢查要 autopilot 兩場至少贏一場，Edge 曾因兩場都輸 46/47，重跑過。
