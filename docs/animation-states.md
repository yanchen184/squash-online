# 球員動畫狀態對照表

畫角色動作幀的依據。遊戲只認狀態名稱，不認角色：新角色只要照這張表交出幀表（`assets/art/players/<id>.json` ＋ 每個狀態一張 sprite sheet），動作、步法與擊球手感就會自動套上。

```
sim 狀態 ──► deriveAnim（src/sim/anim.ts）──► 狀態名稱 ──► 幀表 ──► motionOf 疊加變形（src/render/motion.ts）
```

## 幀表格式

| 項目 | 現行值（kai、mira） | 說明 |
|---|---|---|
| 格子大小 | 352 × 320 px | `cellWidth`、`cellHeight` |
| 錨點 | (176, 310) | 雙腳著地點，對到球員在地上的位置 |
| 朝向 | `back`、`front`、`left`、`right` | 每個狀態四個朝向都要有；缺 `left` 或 `right` 時會拿另一邊水平翻轉 |
| 每個狀態幀數 | 8 | `frames` |
| 揮拍接觸幀 | 第 5.5 幀（0 起算） | `CONTACT_FRAME`，src/render/spritePlayer.ts:13；第 5～6 幀之間是球拍碰球 |

朝向由球員面對的角度決定：`back` 面向前牆（鏡頭看到背面），`front` 面向鏡頭，`left`、`right` 是側身。

## 狀態一覽

| 狀態 | 幀數 | fps | 循環 | 朝向 | 什麼時候播 | 用到它的動作 | 缺幀時的替代 |
|---|---|---|---|---|---|---|---|
| `idle` | 8 | 8 | 是 | 4 | 站定、速度 ≤ 步伐門檻 | 待位、分腿墊步、喘氣、準備接球 | （最後的替代，必須有） |
| `run` | 8 | 14 | 是 | 4 | 速度 ≥ 跑步門檻 | 衝刺、回 T 點、急停滑步 | `shuffle` → `idle` |
| `shuffle` | 8 | 12 | 是 | 4 | 速度介於步伐與跑步之間 | 小碎步調整、前傾起步、低體力慢步 | `run` → `idle` |
| `swing_fore` | 8 | 16 | 否 | 4 | 正手揮拍中（`swingT ≥ 0`） | 抽球、殺球、放短、挑高、反彈、截擊、高壓 | `swing_back` → `idle` |
| `swing_back` | 8 | 16 | 否 | 4 | 反手揮拍中 | 同上 | `swing_fore` → `idle` |
| `lunge` | 8 | 12 | 否 | 4 | 跨步救球後的恢復期（24 tick） | 跨步擊球、撐地起身 | `swing_fore` → `swing_back` → `shuffle` → `idle` |
| `dive` | 8 | 12 | 否 | 4 | 魚躍救球後的恢復期（60 tick） | 魚躍、著地、爬起 | `lunge` → `swing_fore` → `swing_back` → `shuffle` → `idle` |
| `serve` | 8 | 12 | 否 | 4 | 發球揮拍中 | 發球 | `swing_fore` → `idle` |
| `celebrate` | 8 | 10 | 是 | 4 | 對戰模式該分／該局／整場贏的人 | 慶祝 | `idle` |
| `dejected` | 8 | 6 | 是 | 4 | 對戰模式輸的人 | 失落 | `idle` |

包柏的 `run`（8 幀、14 fps）與 `dive`（7 幀、11 fps、不循環）以 PR #58 之前的手繪幀為底（git `6f7039d`），四個朝向都有實際的幀（`left` 不是執行時鏡像，球拍在右手）。在 art-src/mannequin/ 執行：

1. `python rebase.py <work> run`、`python rebase.py <work> dive --frames 7`：back／front／right 取舊幀原樣，left 由 right 鏡像後把球拍移到遠側手（右手）、畫在身體後面，輸出到 `<work>/fixed/`。
2. `python post.py <work> <anim> --write`：腳底貼第 77 列、頭部 x 對齊組中位數、整組身體 x 對齊 idle，寫回 webp 與幀表。
3. `python measure.py <meta.json> <sheet_dir> <anim> <out_dir>`：量頭部擺動。

其餘狀態（四位角色，包柏的 `run`、`dive` 除外）由 art-src/mannequin/stabilize.py 整組穩定化，同樣在 art-src/mannequin/ 執行：

1. `python audit_chars.py --ref <commit> --json <before.json>`：量指定 commit 的頭部 x 全距與平均偏差、面向、`left` 是否為 `right` 鏡像、腳底列；不帶 `--ref` 量工作樹。
2. `python stabilize.py <work> --write`：jimmy `celebrate` 左右列互換；`left` 的鏡像幀由 `right` 鏡像後把球拍畫到身體後面（包柏沒有 `left` 列的狀態新增一列）；頭部全距超過 1 像素的狀態逐朝向鎖頭部 x，整組身體 x 靠近 idle；寫回 webp 與幀表，`<work>` 存每個狀態的前後對照圖與 notes.json。腳本從工作樹讀素材，重跑前先 `git checkout -- assets/art/players`。
3. `left` 的手臂姿勢仍是 `right` 的鏡像，只有球拍改畫在身體後面；真正換手要重畫。

替代規則：src/art/fallback.ts 的 `STATE_FALLBACKS`。每一步先試原朝向，再試左右鏡像；全部不可畫時退到任一可畫的狀態與朝向。

## 揮拍：一套幀，八種球路

八種球路共用 `swing_fore`／`swing_back` 這套幀，差別由 `motionOf` 疊加的變形與播放曲線做出來。畫幀時只要一套完整的「引拍 → 接觸 → 收拍」；第 0～5 幀引拍，第 5～6 幀接觸，第 6～7 幀收拍。

| 球路 | 參考 PixelFX act | 引拍 coil | 出手曲線 | 收拍 tick | 停格幀（60fps） | 收拍特徵 |
|---|---|---|---|---|---|---|
| kill 殺球 | melee/heavy-cleave | 1.0 | 1.9（慢拉快甩） | 18 | 6 | 重擊：前傾 0.32 rad、殘影、鏡頭微震 |
| drive 抽球 | melee/sword-slash | 0.7 | 1.4 | 12 | 4 | 前傾 0.18 rad |
| drop 放短 | melee/claw-swipe | 0.3 | 0.8（一路推出） | 6 | 2 | 動作小、收得快 |
| lob 挑高 | melee/spear-sweep | 0.55 | 1.0 | 14 | 4 | 往上撈 0.16 m、身體後仰 |
| boast / rboast 反彈 | melee/spin-slash | 0.65 | 1.2 | 14 | 4 | 側身轉幅 0.55 |
| volley 截擊 | melee/double-slash | 0.25 | 1.0 | 5 | 2 | 短促、幾乎不引拍 |
| overhead 高壓 | moves/dash-strike | 0.9 | 1.7 | 16 | 5 | 重擊：前傾 0.28 rad、殘影 |

數值出處：src/render/motion.ts 的 `STROKES`。停格幀 = PixelFX act 第一個 hit 的 stop × 30，取整後夾在 2～6；時機完美 +1、失準 −1、魚躍 −1。

時機好壞看得出來：完美與良好的收拍長、乾淨；失準的收拍短，加上左右晃動與往偏的一側歪。

## 步法：疊在 idle／run／shuffle 上的變形

這些動作不需要另外畫狀態，由變形做出來；畫 `idle`、`run`、`shuffle` 時保持雙腳著地點在錨點即可。

| 動作 | 觸發 | 變形 |
|---|---|---|
| 分腿墊步 | 已站穩的球員在對手擊球瞬間（14 tick） | 小跳 0.13 m，落地時壓低 8% |
| 前傾起步 | 加速中 | 往移動方向傾斜，最多 0.2 rad |
| 急停滑步 | `skid > 0` | 反向傾斜 0.16 rad、壓低 7%、橫向撐寬 5% |
| 回 T 點 | 擊球後清位中 | 小步彈跳 0.025 m |
| 準備接球 | 球朝自己飛來 | 壓低 5%、拍面側傾 |
| 低體力 | 體力 < 40（滿 100） | 播放變慢最多 25%；`idle`／`shuffle` 時大口喘氣（每秒 0.8 次起伏）、彎腰 |
| 跨步 | `lunge` 狀態 | 前 55% 壓低 14%、往擊球側伸出，之後起身 |
| 魚躍 | `dive` 狀態 | 撲倒（傾斜 1.1 rad、壓低 25%），著地瞬間再壓一下，最後 40% 爬起 |

## 角色打法

同一套幀，依角色的打法放大或縮小變形幅度（src/game/characters.ts 的 `STYLE_SCALES`）。

| 角色 | 打法 | power 引拍／收拍 | speed 步法 | control 失準晃動抑制 |
|---|---|---|---|---|
| 達達 | 全能 allround | 1.0 | 1.0 | 0.5 |
| 小白 | 力量 power（殺球、重扣） | 1.25 | 0.9 | 0.3 |
| 包柏 | 速度 speed（步伐、撲救、魚躍） | 0.9 | 1.3 | 0.5 |
| 吉米 | 控球 control（放短、反彈、準度） | 0.85 | 1.0 | 1.0 |

畫幀時可以把打法畫進去：小白的 `swing_*` 引拍更大、`lunge` 較穩；包柏的 `run`、`lunge`、`dive` 幅度大；吉米的 `swing_*` 收拍較短、身體穩。

## 交付新角色的檢查

1. 十個狀態各 8 幀、四個朝向，格子 352 × 320，錨點 (176, 310)。
2. `swing_fore`、`swing_back` 第 5～6 幀之間是球拍碰球。
3. 幀表放 `assets/art/players/<id>.json`（`<id>` 與 src/game/characters.ts 的角色 id 相同），src/art/assets.ts 用 `import.meta.glob` 自動登記，不用改程式。缺的狀態依 `src/art/fallback.ts` 退回同角色最接近的狀態。
4. 跑 `npx vitest run tests/art` 與 `npx playwright test e2e/art.spec.ts e2e/pick.spec.ts` 驗證幀表、選角卡片與實機畫面。
