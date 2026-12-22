# WallRally — CrazyGames listing

照表格逐欄貼到 CrazyGames 開發者後台的上傳表單。文案是英文；遊戲依瀏覽器語系切換，非中文語系一律英文。

| 欄位 | 內容 |
|---|---|
| Game name | WallRally |
| Upload | `crazygames/wallrally/wallrally-crazygames.zip`（HTML5，index.html 在根目錄；82 個檔、解壓 7.6 MB；第一場比賽開打前下載約 2.1 MB，數字見 `test/summary.json`） |
| Category | Sports（備選 Casual） |
| Tags | `squash`, `sports`, `3d`, `tournament`, `racket`, `1-player`, `mouse`, `mobile` |
| Orientation | Landscape（直向手機也可玩） |
| Devices | Desktop + Mobile（鍵盤、滑鼠或觸控） |
| Languages | English, Chinese (Traditional) |
| Age rating | PEGI 12（運動競技，無暴力、無血腥、無聊天、無外部連結） |
| Ads | rewarded：輸掉一局時「Watch ad and replay」重打該局最後一分（每場最多一次）；巡迴賽結算「Watch an ad: double XP」（每場最多一次）。兩種之間至少隔 60 秒。midgame：離開結算畫面時，距上一支廣告滿 3 分鐘才播。happytime：贏下巡迴賽一站或解鎖新球拍時 |
| Covers | `covers/cover-1920x1080.png`、`covers/cover-800x1200.png`、`covers/cover-800x800.png`（`crazygames/tools/make_key_art.py` 合成：遊戲內實機畫面當玻璃球場背景，加上遊戲內像素角色小白正手殺球、達達飛撲、擊球爆光、速度線與球的拖尾） |

## Short description

Fast 3D squash against the computer. Climb three tours, earn stars, unlock new players and racket skins.

## Description

WallRally is an original 3D squash game. Read the bounce off the front wall, get to the ball and pick your shot: a low drive, a soft drop, a high lob or a hard kill. Every shot costs stamina and builds momentum, so long rallies are a battle of legs as much as of aim.

- Tour mode: 12 stages across the Club Circuit, the City Open and the Glass Masters. Win a stage to open the next; win convincingly to earn up to 3 stars.
- Unlock three more players by winning tour stages, and new courts and weather as you level up.
- Collect six racket skins, each with its own swing trail and hit flash, by clearing tour stages and earning stars.
- Three daily goals each day, a level bar and a day streak.
- Quick matches against the computer at three difficulty levels.
- The first match shows the controls inside the game; dismiss it any time. A match takes 2–5 minutes.
- Progress is saved automatically.

## Controls

- Move: arrow keys or WASD
- Shots: J drive, K drop, L lob, I kill
- Mouse / touch (simple mode): tap where you want the ball to go
- Touch (advanced mode): pull back from the ball and release to hit
- Pause: Esc or the Pause button

## Retention design (internal, not for the form)

| 做了什麼 | 為什麼 |
|---|---|
| 主入口「Play」直接開打下一站，一鍵進比賽 | CrazyGames 新玩家要 ≤1 click 進遊戲；Basic Launch 玩家少，線上配對配不到人，所以主軸是對電腦的巡迴賽 |
| 3 個巡迴賽共 12 站，難度 easy → normal → hard，後段改三戰兩勝 | 給 10 分鐘以上的目標：每站 2–5 分鐘，打完一個巡迴賽約 15 分鐘 |
| 每站 0–3 星（贏、沒掉局、對手得分少） | 讓已過的站有重打理由（收集滿星，總共 36 顆） |
| 贏特定站解鎖角色（包柏、吉米、小白），初始只有達達 | 收集與解鎖是明確的中期目標 |
| 6 款原創球拍皮膚：3 款贏指定站解鎖（俱樂部第 3 站、城市第 2 站、玻璃第 1 站），3 款看總星數解鎖（6、15、27 顆）；在選角畫面換，場上改變揮拍殘影色與擊球閃光 | 角色解鎖之間的空檔也有東西可拿；星數門檻讓已過的站有重打拿星的理由 |
| 結算畫面顯示總星數（★ n／36）與「下一把球拍」卡：名稱、圖、還差幾顆星或要贏哪一站；剛解鎖時改成「新球拍！到選角畫面換上」 | 每場結束都看到下一個具體目標，直接接「下一站」按鈕，讓人想再打一場 |
| 經驗值與等級，等級解鎖天氣與場地 | 每場都有進度條往前，輸了也拿經驗 |
| 每天 3 個每日目標（依日期固定挑選）＋全部完成獎勵、連續天數 | 明天回來的理由 |
| 遊戲內提示列出操作，可隨時關閉，第一次回擊（不含發球）後自動收起 | 教學在遊戲中、可跳過 |
| rewarded 只放在兩個自然位置：輸一局時重打最後一分、巡迴賽結算經驗加倍；每場各一次、兩支廣告至少隔 60 秒 | 符合「不是每次死亡都問、不連續」 |
| midgame 只在離開結算畫面時，至少隔 3 分鐘 | 符合自然停頓、最多每 3 分鐘一次 |

## Art sources (internal)

| 素材 | 來源 |
|---|---|
| 球拍卡圖 `assets/rackets/*.webp`（256×256，各 17–24 KB，`loading="lazy"`） | Ember、Tidal、Neon Volt、Sakura、Frost：Codex 產圖，`crazygames/tools/make_racket_card.py` 去背轉 webp；Aurora、Classic：同一支工具鏈從 Ember 原圖重新上色 |
| 封面 | `crazygames/tools/make_key_art.py`，只用遊戲內 sprite 與實機截圖，不含照片 |
| 場上球拍 | sprite 裡的拍框不換色；皮膚改變揮拍殘影與擊球閃光的色盤 |

## Test evidence

- `test/result.md`、`test/summary.json`：Playwright Chromium 跑 `test/verify.mjs`（SDK local mode）
- `test/msedge/`：同一支腳本用本機 Edge 跑
- 截圖：`test/*.png`（1440×900 桌機、800×450 iframe、390×844 手機）
