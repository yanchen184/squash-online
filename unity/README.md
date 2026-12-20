# 迴牆對決 Unity 版

Unity 6 WebGL 版的迴牆對決，第一回合：單人對電腦打一局。線上：https://squash-unity.yanchen.app

```
頁面 DOM（選角／倒數／HUD／結算／軌跡） ⇄ SendMessage / WR_Send ⇄ GameDirector ⇄ C# 模擬（與網頁版逐 tick 相同）
```

![比賽畫面](docs/images/match-1440.png)

## 建置與部署

1. 在 repo 根目錄 `npm ci`（部署用 repo 內的 wrangler）。
2. 建置：`powershell -NoProfile -ExecutionPolicy Bypass -File unity/scripts/build-webgl.ps1`，輸出在 `unity/Build/WebGL`，log 在 `unity/Logs/build-webgl.log`。
3. 部署：`powershell -NoProfile -ExecutionPolicy Bypass -File unity/scripts/deploy-webgl.ps1`。
4. 驗版本：`curl https://squash-unity.yanchen.app/version.txt` 等於 `git rev-parse HEAD`。

## 測試

| 指令 | 內容 |
|------|------|
| `bash unity/tools/simreport/run.sh test` | 擊球模型、得分、角色評分、AI 對打 |
| `bash unity/tools/simreport/run.sh human 600` | 人類失誤模擬回球率（C#） |
| `npx vitest run --config unity/tools/parity/vitest.config.ts` | 網頁版同一組模擬，用來對照 |

## 東西放哪

| 路徑 | 內容 |
|------|------|
| `Assets/Scripts/Sim` | 網頁版 `src/sim` 的 C# 移植，不引用 UnityEngine |
| `Assets/Scripts/Control` | 拉拍轉擊球、點地移動 |
| `Assets/Scripts/Game` | `GameDirector`、角色表、與頁面的橋接、打擊感 |
| `Assets/Scripts/View` | 場地、球員精靈、落點圈、移動標記、鏡頭 |
| `Assets/WebGLTemplates/WallRally` | 頁面 DOM、CSS、`ui.js` |
| `Assets/Editor` | 命令列建置與場景產生 |
| `tools/art/convert.py` | 從 repo 的像素圖產生 `Assets/Resources/Players` 與頭像 |

## 網址參數

| 參數 | 作用 |
|------|------|
| `auto=1` | 雙方由電腦操作，自動開始 |
| `speed=N` | 模擬倍速 |
| `me` / `them` | 搭配 `auto=1`；角色 id：`baobo`、`dada`、`jimmy`、`xiaobai` |
| `diff` | 搭配 `auto=1`；`easy`、`normal`、`hard` |
| `seed` | 亂數種子 |
