# 迴牆對決 WallRally（灰盒）

原創 3D 壁球，目前是單機灰盒版：用來驗證物理、規則與動畫狀態。線上：https://squash.yanchen.app

鍵盤 → `src/game/keys.ts` → `step()`（`src/sim`，60 Hz 純 TS）→ `animationOf()` → three.js 灰盒（`src/render`）

![灰盒比賽畫面](docs/images/match-1440.png)

## 安裝與執行

1. `npm install`
2. `npm run dev`（http://localhost:4417）
3. `npm test`（單元測試＋AI 自我對打）
4. `npx playwright install chromium && npx playwright test`（e2e，截圖寫到 `docs/images/`）
5. `npm run deploy`（build → 寫 `dist/version.txt` → wrangler 部署到 squash.yanchen.app）

網址參數：`?autopilot` 讓 AI 代打自己，`?speed=8` 八倍速。

## 操作

| 鍵 | 動作 |
|---|---|
| 方向鍵／WASD | 移動 |
| 空白鍵／J | 揮拍 |
| 擊球瞬間不按／左右／前／後 | 直線／斜線／短球／高球；靠側牆按前＝boast |

## 東西放哪

| 路徑 | 內容 |
|---|---|
| `src/sim/constants.ts` | 手感參數表（全部數值） |
| `src/sim/physics.ts` | 球：重力、阻力、旋轉、各面反彈、熱度 |
| `src/sim/player.ts` | 人：加速、滑步、lunge、dive、碰撞、朝向 |
| `src/sim/shots.ts` | 球路、旋轉、揮拍時機 |
| `src/sim/match.ts` | 規則與計分（PAR 11、10:10 領先 2 分、三局兩勝） |
| `src/sim/anim.ts` | 給畫面層的動畫狀態 `animationOf(state, side)` |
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

## 美術與素材預覽

![素材預覽頁：玻璃展演場](docs/images/art/court-glass.png)

`/art-preview/` 可切換角色、狀態、朝向、球場，逐幀前後、播放暫停，並列出每張圖的尺寸、大小、載入毫秒。

| 路徑 | 內容 |
|---|---|
| `docs/art-direction.md` | 美術方向：鏡頭、色票、sprite 規格、各狀態 fps、兩座球場、動態元素 |
| `docs/art-qa.md` | 幀一致性檢查（自動量測＋逐張目視） |
| `src/art/animation.ts` | `{state, facing, speed, t}` → 幀矩形（規格：`openspec/specs/art-animation/spec.md`） |
| `src/art/court/` | 球場場景：觀眾循環、燈光、牆面球痕淡出、粒子、球拖尾、鏡頭震動（reduce-motion 時關閉） |
| `assets/art/players/<id>/<state>.webp` | 球員 sprite sheet：8 幀 × 4 朝向，WebP q88；`<id>.json` 為幀表 |
| `assets/art/court/` | 球場貼圖、觀眾、特效圖集與 `court.json` |
| `art-src/` | 素材產線：Codex 生圖提示詞、`process_players.py`／`process_court.py` 切圖轉檔、`shoot.mjs` 截圖 |

重新產生素材：

1. `art-src/run_jobs.sh art-src/prompts/all-jobs.txt 4`（Codex 生原圖到 `art-src/raw/`，已存在的略過）
2. `python art-src/process_players.py && python art-src/process_court.py`
3. `python art-src/qa_report.py`（更新 `docs/art-qa.md`）
4. `npm run build && npx vite preview --port 4417`，再 `node art-src/shoot.mjs http://localhost:4417`（截圖寫到 `docs/images/art/`）
