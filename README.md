# 迴牆對決 WallRally

原創 3D 壁球：對戰 AI（三種難度、三局兩勝）、練習、三段教學，自動判 let／stroke／no let；登入大廳帳號後可用房號線上 1v1。兩座美術球場（木地板俱樂部、玻璃展示場）、四位角色（包柏、達達、吉米、小白），開打前選角。線上：https://squash.yanchen.app（wallrally.yanchen.app 同一個 Worker）

鍵盤 → `src/game/keys.ts` → `step()`（`src/sim`，60 Hz 純 TS）→ `animationOf()` → three.js 美術球場＋sprite 球員（`src/render`，貼圖載入前顯示灰盒）

| 木地板俱樂部 | 玻璃展示場 |
|---|---|
| ![俱樂部球場](docs/images/art-club-xiaobai.png) | ![玻璃球場](docs/images/art-glass-jimmy.png) |

| 選單 | 裁判判 Let | 結算 |
|---|---|---|
| ![選單](docs/images/menu-1440.png) | ![Let 判決](docs/images/let-call-1440.png) | ![結算](docs/images/result-1440.png) |

## 線上 1v1

瀏覽器 ─WebSocket（只送輸入）→ Worker `/api/rooms/<房號>/ws` → Durable Object `RoomDO`（60 Hz 權威模擬）→ 狀態快照 → 客戶端預測＋插值

| 房間 | 比賽中（右上延遲） | 結算（依觀看者） |
|---|---|---|
| ![房間](docs/images/online-room.png) | ![比賽](docs/images/online-play.png) | ![結算](docs/images/online-result-guest.png) |

- 登入：在 game.yanchen.app 登入，遊戲向大廳換一次性票證（ES256，`aud=squash-online`，jti 只能用一次）。單機不用登入。
- 一人「開房」拿 4 碼房號，另一人輸入房號加入，雙方按準備開打，三局兩勝。
- 斷線 30 秒內回來接續原座位，逾時判斷線方輸。

## 安裝與執行

1. `npm install`
2. `npm run dev`（http://localhost:4417）
3. `npm test`（單元測試＋AI 自我對打）
4. `npx playwright install chromium && npx playwright test`（e2e 跑在 `wrangler dev` 上，搭 `e2e/fake-lobby.mjs` 假大廳；截圖寫到 `docs/images/`）。`E2E_PORT=4612` 換本機埠；`BASE_URL=https://wallrally.yanchen.app npx playwright test e2e/touch.spec.ts e2e/keyboard.spec.ts` 直接打正式站
5. `npm run deploy`（build → 寫 `dist/version.txt` → wrangler 部署到 squash.yanchen.app 與 wallrally.yanchen.app）
6. `node e2e/prod-match.mjs`（正式環境：註冊兩個大廳帳號、從大廳卡片進遊戲、線上三局兩勝含一次斷線重連；截圖寫到 `docs/images/prod/`）

網址參數：`?autopilot` 讓 AI 代打自己，`?speed=8` 八倍速（單機），`?online=1` 開線上頁，`?room=<房號>` 直接加入，`?court=club|glass&player=<角色>&opponent=<角色>` 指定球場、自己與對手的角色（單機；角色為 `baobo`、`dada`、`jimmy`、`xiaobai`），`?touchpilot` 在 `window.__wallrallyHint()` 公開代打 AI 的輸入給觸控／鍵盤 e2e 照著按。

## CrazyGames 版

英文介面、單人巡迴賽、CrazyGames SDK 廣告與存檔；規格見 `openspec/specs/crazygames/spec.md`，上架資料見 `crazygames/wallrally/listing.md`。

1. `npm run pack:crazygames`（build 到 `dist-crazygames/` → 打包成 `crazygames/wallrally/wallrally-crazygames.zip`）
2. `node crazygames/wallrally/test/verify.mjs`（SDK local 模式全流程：一鍵開打、獎勵與插頁廣告、存檔、800×450、390 手機；結果寫到 `crazygames/wallrally/test/result.md`）。`CG_CHANNEL=msedge` 改用 Edge，結果寫到 `crazygames/wallrally/test/msedge/`
3. `CG_SCALE=1.5 node crazygames/wallrally/test/cover-shot.mjs .scratch/hires` → `python crazygames/tools/make_covers.py .scratch/hires`（封面 1920×1080、800×1200、800×800 寫到 `crazygames/wallrally/covers/`）

| 東西 | 位置 |
|------|------|
| 平台層（SDK 包裝） | `src/platform/` |
| 生涯、每日目標、進度 | `src/career/` |
| 廣告節奏 | `src/platform/adpolicy.ts` |
| 英文翻譯表 | `src/i18n/en.ts` |

## 操作

| 鍵 | 動作 |
|---|---|
| 方向鍵／WASD | 移動 |
| 空白鍵／J | 揮拍 |
| 擊球瞬間不按／左右／前／後 | 直線／斜線／短球／高球；靠側牆按前＝boast |

手機／平板預設「簡單」觸控操作（`src/game/simple.ts`、`src/game/pull.ts`）：

| 手勢 | 動作 |
|---|---|
| 點地板 | 跑到那個位置（地上出現標記，再點換新目標）；滑鼠點地板也可以 |
| 按住拉出去放開 | 擊球（彈弓式）：拉的方向＝球的方向，拉越快球越快，拉越遠球越高；放開時機決定擊球品質 |
| 拉向側牆（偏離正上方 60° 以上） | 反角／逆反角 |

弓步、飛撲、讓位自動。拉動時畫面顯示箭頭（長度＝高度、顏色藍黃紅＝慢中快）和球路文字。設定頁「觸控操作」可切到「進階」；網址參數 `?controls=simple|advanced` 直接指定。

調手感：網址加 `?tune=1`（例如 `https://wallrally.yanchen.app/?tune=1`）開出拉弓手感面板（`src/game/tunepanel.ts`），可即時調死區、距離／速度曲線、瞄準吸附、預拉緩衝，數值存在這台瀏覽器的 localStorage；「重設」回到 `src/game/pulltune.ts` 的 `DEFAULT_TUNE`，「匯出紀錄 JSON」下載這台瀏覽器的擊球紀錄。

![iPhone 直式拉弓擊球](docs/images/simple-iphone-pull.png)

進階觸控（`src/game/touch.ts`）：

| 控制 | 動作 |
|---|---|
| 左下浮動搖桿 | 移動（手指按哪裡哪裡就是中心） |
| 揮拍 | 揮拍，球路看搖桿方向 |
| 高球／短球／斜線 | 揮拍並鎖定該球路（靠側牆的短球＝boast） |

正反拍自動。觸控與鍵盤走同一組輸入位元（`src/game/input.ts`），碰螢幕切觸控、按鍵切鍵盤。直式時球場畫在控制列上方。

![iPhone 直式觸控](docs/images/touch-iphone-play.png)

## 音效

全部在執行時用 WebAudio 合成（`src/audio/sfx.ts` 音效、`src/audio/music.ts` 背景音樂），沒有音檔、沒有第三方素材，不涉及授權。設定頁有主音量、音效開關、音樂開關，存在 localStorage。

## 東西放哪

| 路徑 | 內容 |
|---|---|
| `src/sim/constants.ts` | 手感參數表（全部數值） |
| `src/sim/physics.ts` | 球：重力、阻力、旋轉、各面反彈、熱度 |
| `src/sim/player.ts` | 人：加速、滑步、lunge、dive、碰撞、朝向 |
| `src/sim/shots.ts` | 球路、旋轉、揮拍時機 |
| `src/sim/match.ts` | 規則與計分（PAR 11、10:10 領先 2 分、三局兩勝） |
| `src/sim/anim.ts` | 給畫面層的動畫狀態 `animationOf(state, side)` |
| `src/sim/ai.ts` | AI 三種難度參數 `AI_PROFILES`、代打用 `HUMAN_PROXY` |
| `src/game/referee.ts` | let／stroke／no let 判決卡文字 |
| `src/game/tutorial.ts` | 三段教學與完成條件 |
| `src/game/stats.ts` | 結算統計（回合數、最長回合、球路次數） |
| `src/game/feel.ts` | 擊球時機 early／perfect／late、hit-stop |
| `src/render/player.ts` | `PlayerRenderer` 介面與灰盒膠囊 |
| `src/render/spritePlayer.ts` | sprite 球員：依模擬狀態選幀，揮拍接觸幀對齊 `SWING_SWEET` |
| `src/render/artCourt.ts` | 美術球場、攝影師閃光、擊球／撞牆／落地特效 |
| `src/render/motion.ts` | 各球路揮拍、步法、體力姿態與停格幀數（`STROKES`） |
| `src/effects/` | PixelFX 特效對照（`catalog.ts`）與播放層 |
| `src/game/weather.ts`、`src/render/weather.ts` | 天氣清單、抽選與畫面 |
| `docs/animation-states.md` | 美術畫動作幀用的狀態對照表 |
| `src/art/fallback.ts` | 缺幀退回表（只退到同角色已有的狀態） |
| `src/online/controller.ts` | 線上流程：登入、開房／加入、準備、延遲、斷線提示 |
| `worker/room-do.ts` | 房間 Durable Object：票證、座位、權威模擬、重連寬限 |
| `openspec/specs/` | 規格（`OPENSPEC_TELEMETRY=0 npx -y @fission-ai/openspec@2.1.0 validate --specs --strict`） |

## 手感參數

| 參數 | 值 | 意義 |
|---|---|---|
| GRAVITY / AIR_DRAG | 7.2 m/s² / 0.08 | 重力、每秒阻力 |
| FRONT / SIDE / BACK / FLOOR_RESTITUTION | 0.74 / 0.62 / 0.58 / 0.6 | 法向反彈 |
| WALL / FLOOR_FRICTION | 0.9 / 0.85 | 切向摩擦 |
| MAGNUS / SPIN_FLOOR / SPIN_WALL / SPIN_DECAY | 1.1 / 0.22 / 0.8 / 0.55 | 旋轉 |
| HEAT_PER_HIT / HEAT_BOUNCE | 0.04 / 0.06 | 熱度 |
| SHOT_MAX_SPEED | 21 m/s | 出手速度上限（× 力道） |
| PLAYER_SPEED / PLAYER_ACCEL / PLAYER_BRAKE | 3.7 m/s / 0.22 / 0.3 | 移動 |
| SKID_SPEED / SKID_TICKS / SKID_BRAKE | 2.4 m/s / 8 / 0.12 | 滑步 |
| REACH / LUNGE_REACH / DIVE_REACH | 1.05 / 1.45 / 1.8 m | 觸及範圍 |
| LUNGE_RECOVER_TICKS / LUNGE_RECOVER_SPEED | 24 / 0.4 | lunge 恢復 |
| DIVE_MAX_Y / DIVE_RECOVER_TICKS | 0.45 m / 60 | dive |
| SWING_ACTIVE_FROM–TO / SWING_SWEET | 2–17 / 9 tick | 揮拍窗口 |
| PLAYER_RADIUS | 0.34 m | 兩人中心至少 0.68 m |

## 擊球動作與特效

每種球路（kill、drive、drop、lob、boast、截擊、高壓）有自己的引拍、出手曲線、收拍與停格幀數（2～6 幀），時序取自 PixelFX 的 act 資料；完美與失準的收拍不同。步法有 split-step、起步前傾、急停、lunge、魚躍與起身、回 T 小碎步，體力低於 40 時動作變慢並喘氣。全部是表現層，不改模擬。數值見 `openspec/specs/game-feel/spec.md`。

![kill 擊球](docs/images/motion/club-kill.png)

## 天氣

玻璃球場為室外，有晴天、黃昏、夜晚・螢火蟲、櫻花、下雪、極光六種；俱樂部球場為室內，只變燈光與窗景。設定頁選「隨機」或指定，網址參數 `?weather=<id|random>` 可覆寫；線上對戰由房主建房時決定。掉幀時粒子自動減半，最低 25%。

![玻璃球場下雪](docs/images/weather/glass-snow.png)

## 美術與素材預覽

![素材預覽頁：玻璃展演場](docs/images/art/court-glass.png)

`/art-preview/` 可切換角色、狀態、朝向、球場，逐幀前後、播放暫停，並列出每張圖的尺寸、大小、載入毫秒。

| 路徑 | 內容 |
|---|---|
| `docs/art-direction.md` | 美術方向：鏡頭、色票、sprite 規格、各狀態 fps、兩座球場、動態元素 |
| `docs/art-qa.md` | 幀一致性檢查（自動量測＋逐張目視） |
| `src/art/animation.ts` | `{state, facing, speed, t}` → 幀矩形（規格：`openspec/specs/art-animation/spec.md`） |
| `src/art/court/` | 球場場景：前牆攝影師、燈光、牆面球痕淡出、粒子、球拖尾、鏡頭震動（reduce-motion 時關閉） |
| `assets/art/players/<id>/<state>.webp` | 球員 sprite sheet：8 幀 × 4 朝向，WebP q88；`<id>.json` 為幀表 |
| `assets/art/court/` | 球場貼圖、特效圖集與 `court.json` |
| `art-src/` | 素材產線：Codex 生圖提示詞、`process_players.py`／`process_court.py` 切圖轉檔、`shoot.mjs` 截圖 |

重新產生素材：

1. `art-src/run_jobs.sh art-src/prompts/all-jobs.txt 4`（Codex 生原圖到 `art-src/raw/`，已存在的略過）
2. `python art-src/process_players.py && python art-src/process_court.py`
3. `python art-src/qa_report.py`（更新 `docs/art-qa.md`）
4. `npm run build && npx vite preview --port 4417`，再 `node art-src/shoot.mjs http://localhost:4417`（截圖寫到 `docs/images/art/`）

補上的 sheet 跑完第 2 步、`<id>.json` 有了幀矩形就會被遊戲使用，不需改程式。

### 遊戲內載入

| 項目 | 大小 |
|---|---|
| 首屏（兩位角色的 idle／run／shuffle＋所選球場 6 張） | 約 2.8 MB |
| 一場比賽全部素材（21 張 WebP，背景載入其餘狀態） | 5.84 MB |
| JS（gzip 前） | 650 KB |

設定頁選球場；「對戰 AI」先進選角畫面，對手從另外三位隨機挑一位（網址參數見上方）。線上大廳兩人各自選角，開打時同步。

| 選角（桌機） | 選角（手機直式） |
|---|---|
| ![選角桌機](docs/images/pick-1280.png) | ![選角手機](docs/images/pick-pixel7-portrait.png) |

幀率低於 50 fps 時自動調降繪製解析度（每次 0.25，最低 0.5 倍），連續 3 秒高於 58 fps 再升回（`src/render/resolution.ts`）。

### Mira 缺圖（目前退回的狀態）

| 狀態 | 缺的朝向 | 退回 |
|---|---|---|
| `swing_back` | front、left、right | `swing_fore` 同朝向 |
| `lunge` | 全部 | `swing_fore` |
| `dive` | 全部 | `swing_fore` |
| `serve` | 全部 | `swing_fore` |
| `celebrate`、`dejected` | 全部 | `idle` |

## 第三方授權

| 套件 | 來源 | 授權 | 用在 |
|---|---|---|---|
| PixelFX | github.com/patch-gg/pixelfx（commit 5294518） | MIT，Copyright (c) 2026 Patch、Copyright (c) 2026 Hugo Duprez | 擊球、撞牆、擦邊、tin、出界特效（`src/effects/`）；未使用 Patch Pixel 字型 |
