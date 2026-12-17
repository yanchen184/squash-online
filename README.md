# 迴牆對決 WallRally（灰盒）

原創 3D 壁球單機版：對戰 AI（三種難度、三局兩勝）、練習、三段教學，自動判 let／stroke／no let。人物仍是灰盒膠囊，美術待接。線上：https://wallrally.yanchen.app

鍵盤 → `src/game/keys.ts` → `step()`（`src/sim`，60 Hz 純 TS）→ `animationOf()` → three.js 灰盒（`src/render`）

![灰盒比賽畫面](docs/images/match-1440.png)

| 選單 | 裁判判 Let | 結算 |
|---|---|---|
| ![選單](docs/images/menu-1440.png) | ![Let 判決](docs/images/let-call-1440.png) | ![結算](docs/images/result-1440.png) |

## 安裝與執行

1. `npm install`
2. `npm run dev`（http://localhost:4417）
3. `npm test`（單元測試＋AI 自我對打）
4. `npx playwright install chromium && npx playwright test`（e2e，截圖寫到 `docs/images/`）
5. `npm run deploy`（build → 寫 `dist/version.txt` → wrangler 部署到 wallrally.yanchen.app）

網址參數：`?autopilot` 讓 AI 代打自己，`?speed=8` 八倍速。

## 操作

| 鍵 | 動作 |
|---|---|
| 方向鍵／WASD | 移動 |
| 空白鍵／J | 揮拍 |
| 擊球瞬間不按／左右／前／後 | 直線／斜線／短球／高球；靠側牆按前＝boast |

## 音效

全部在執行時用 WebAudio 合成（`src/audio/sfx.ts`：振盪器＋雜訊包絡），沒有音檔、沒有第三方素材，不涉及授權。設定頁可調音量、靜音。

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
| `src/render/player.ts` | `PlayerRenderer` 介面（灰盒膠囊；美術之後從這裡接） |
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
