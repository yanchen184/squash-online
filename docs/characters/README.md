# 角色設定圖

迴牆對決的四位可選角色，取代 Kai／Mira。名冊在 `src/game/characters.ts`；「對戰 AI」與線上大廳都先選角。還沒交幀表的角色在選角畫面顯示剪影，遊戲內暫用 Kai 的幀。

![陣容](images/lineup.webp)

| 角色 | 打法 | 主色 | 輪廓特徵 | 規範 |
|------|------|------|------|------|
| 包柏 | 速度型 | 螢光綠 #B6F23A／淺灰外套 | 最瘦、圓框眼鏡、亂髮 | [baobo.md](baobo.md) |
| 達達 | 全能型 | 陽光黃 #F5C21B／白 T | 中等體型、平順側分髮、左手錶 | [dada.md](dada.md) |
| 吉米 | 控球型 | 天青 #3FC4E8／藏青長袖 | 瘦長、圓弧平瀏海、脖圍 | [jimmy.md](jimmy.md) |
| 小白 | 力量型 | 橘紅 #FF5A1F／黑 polo | 最壯、側分整齊髮 | [xiaobai.md](xiaobai.md) |

## 共同規範

- 畫風跟現有球員 sprite 一致：cel-shading 兩階陰影、深藏青粗外框 #1B2238、約 5.5 頭身（見 `docs/art-direction.md`）。
- 一律右手持拍；手臂從肩膀接出、手指握住握把、每隻手最多五指。
- 圖上不放任何文字或 logo。
- 真人照片不進 repo。

## 生圖

設定圖用 `art-src/gen.sh` 生成，參考圖第一張是本人照片裁切（不在 repo），第二張是 Kai idle 的兩格畫風參考：

```bash
bash art-src/gen.sh sheet-<id> art-src/prompts/characters/<id>-sheet.txt <照片裁切.jpg> <畫風參考.png>
```

陣容圖以四張無字設定圖當參考：`art-src/prompts/characters/lineup.txt`。中文標題、說明與色票由 `python art-src/annotate_characters.py` 加上。

之後畫動作幀時，每張都附該角色的 `images/<id>-sheet-raw.png` 當參考圖。
