# 迴牆對決 — 美術方向

three.js 3D 球場 ＋ 2D 手繪 sprite 看板（billboard）球員。原創角色與球場，不沿用任何既有遊戲的角色、美術或版面。

## 鏡頭與空間

| 項目 | 數值 |
|------|------|
| 座標 | 前牆 z=0、後牆 z=9.75、球場寬 6.4 m、y 向上（`src/art/court/dimensions.ts`） |
| 鏡頭 | 球員後上方：位置 (0, 3.4, 13.15)，看向 (0, 1.1, 4.1)，FOV 50 |
| 球員 | `THREE.Sprite` 看板，永遠面向鏡頭；腳底錨點對齊地面 |
| 比例 | 126 px = 1 m（站姿約 225 px ≈ 1.78 m） |
| 朝向 | 依移動方向選 4 個朝向之一（`facingFromDirection`）：往前牆 back、往鏡頭 front、左右 left／right |

## 調色盤

| 用途 | 色碼 |
|------|------|
| 線稿 | #1B2238（深藏青粗線） |
| Kai 球衣／頭帶、球拍 | #19B5A5 ／ #FF8A1E |
| Mira 球衣／球拍 | #7B4DFF ／ #FFD400 |
| 木地板俱樂部：場線、背景 | #D8342C、#2A1D16 |
| 玻璃展示場：場線、tin、背景 | #F4F7FF、#7B4DFF、#070B1C |
| 介面強調色 | #FF8A1E |

風格：cel-shading 兩階陰影＋深藏青粗外框。球衣可換色：執行時把球衣色相帶（±22°）旋轉到目標色相，皮膚、白、黑、球拍不動（`src/art/kits.ts`）。

## 球員 sprite

| 項目 | 規格 |
|------|------|
| 角色 | Kai（刺蝟黑髮、橘頭帶、湖水綠球衣）、Mira（深棕高馬尾、紫球衣、黃球拍） |
| 狀態 | idle、run、shuffle、swing_fore、swing_back、lunge、dive、serve、celebrate、dejected |
| 每張 sheet | 8 欄 × 4 列（back、front、left、right），格子 352×320，錨點 (176, 310)，2816×1280 |
| left 列 | 由 right 原圖水平鏡像產生 |
| 格式 | WebP quality 88、method 6、保留透明；每球員一份 JSON 幀表 |

| 狀態 | 幀數 | fps | 循環 |
|------|------|-----|------|
| idle | 8 | 8 | 是 |
| run | 8 | 14（依速度 ×0.5～1.6） | 是 |
| shuffle | 8 | 12（依速度 ×0.5～1.6） | 是 |
| swing_fore／swing_back | 8 | 16 | 否 |
| lunge／dive／serve | 8 | 12 | 否 |
| celebrate | 8 | 10 | 是 |
| dejected | 8 | 6 | 是 |

## 球場

| | 木地板俱樂部 `club` | 玻璃展示場 `glass` |
|---|---|---|
| 地板 | 淺色楓木條紋 | 深藍亮面地板 |
| 牆 | 白牆貼圖；左牆、後牆是玻璃 | 四面玻璃＋頂緣金屬框 |
| 觀眾 | 左側 3 排 | 左右各 5 排 |
| 燈光 | 吊燈點光源，約每 7 秒閃爍 | 4 道加成混色光束左右掃 |

## 靈動元素

| 元素 | 實作（`src/art/court/`） |
|------|------|
| 觀眾循環 | 每位觀眾 4 幀（看、拍手開、拍手合、雙手舉高），各自相位；得分時 `cheer()` 全場歡呼 |
| 燈光 | 吊燈閃爍、展示場光束掃動 |
| 牆面球印 | `WallMarks`：擊牆處貼印，4 秒淡出，最多 24 個 |
| 粒子 | `Particles`：落地揚塵、擊球汗水（重力 9.8）、擊牆火花 |
| 球拖尾 | `BallTrail`：9 個殘影，長度與透明度隨球速 |
| 鏡頭震動 | `CameraShake`：trauma² 震幅；勾選 reduce-motion 或系統 `prefers-reduced-motion` 時停用 |

## 素材來源

所有圖片由 Codex 生成（`art-src/gen.sh`，提示檔在 `art-src/prompts/`），綠幕 #00FF00 去背後由 `art-src/process_players.py`、`art-src/process_court.py` 切格、縮放、輸出 WebP 與 JSON。逐幀檢查結果見 `docs/art-qa.md`。

## 新角色

包柏、達達、吉米、小白四位角色的設定圖與規範在 `docs/characters/`，尚未接入遊戲。
