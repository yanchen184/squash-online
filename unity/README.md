# 迴牆對決 Unity 版

Unity 6 WebGL 版的迴牆對決：單人對電腦（不用登入）、線上 1v1（用遊戲大廳 game.yanchen.app 的帳號，開房或輸入房號）。網址：https://squash-unity.yanchen.app

```
頁面 DOM（選角／倒數／HUD／結算／軌跡） ⇄ SendMessage / WR_Send ⇄ GameDirector ⇄ C# 模擬（與網頁版逐 tick 相同）
線上：net.js（大廳 SDK 取票，aud=squash-unity）⇄ POST /api/rooms、WebSocket /api/rooms/<房號>/ws ⇄ RoomDO（驗票 + 網頁版 RoomCore + 模擬，權威方）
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
| `SNAP_OUT=/tmp/snap.jsonl npx vitest run --config unity/tools/parity/vitest.config.ts snapshot` 後 `bash unity/tools/simreport/run.sh snapshot /tmp/snap.jsonl` | 線上快照 JSON 解碼後重播，與網頁版逐 tick 比對 |
| `npx tsc -p unity/deploy/tsconfig.json` | 部署端 Worker 與房間的型別檢查 |
| `"C:/Program Files/Unity/Hub/Editor/6000.3.4f1/Editor/Unity.exe" -batchmode -quit -projectPath unity -executeMethod WallRally.EditorTools.RigReport.CommandLine -reportDir <資料夾> -logFile <資料夾>/rig.log` | 四位角色各打 3 場電腦對電腦：每次擊球拍面中心到球心的距離、跑步時頭部上下幅度，寫進 `rig-report.txt`；每位角色一張 10 種動作的截圖 `rig-<id>.png` |

## 東西放哪

| 路徑 | 內容 |
|------|------|
| `Assets/Scripts/Sim` | 網頁版 `src/sim` 的 C# 移植，不引用 UnityEngine |
| `Assets/Scripts/Control` | 拉拍轉擊球、點地移動 |
| `Assets/Scripts/Game` | `GameDirector`、角色表、與頁面的橋接、打擊感 |
| `Assets/Scripts/View` | 場地、球員 3D 低多邊形模型與骨架動畫（`Character*.cs`，程式建模、不用外部素材）、落點圈、移動標記、鏡頭 |
| `Assets/Scripts/Game/GameDirector.Net.cs` | 線上模式：本地預測、快照校正、比分與結果 |
| `Assets/Scripts/Game/Predictor.cs`、`StateJson.cs`、`Json.cs` | 預測重播、快照 JSON 轉 `MatchState` |
| `Assets/WebGLTemplates/WallRally` | 頁面 DOM、CSS、`ui.js`；線上連線 `net.js` |
| `deploy/worker.ts`、`deploy/room-do.ts` | Cloudflare Worker：靜態檔、`GET /api/config`、`POST /api/rooms` 驗票開房、房間 Durable Object（hello 驗票，名字取自大廳）；票證只能用一次，由 `worker/ledger.ts` 的 `TicketLedger` 記錄 |
| `Assets/Editor` | 命令列建置、場景產生、`RigReport`（角色擊球對位與跑步頭部晃動報告） |
| `tools/art/convert.py` | 從 repo 的像素圖產生大廳頭像與場地貼圖 |

## 網址參數

| 參數 | 作用 |
|------|------|
| `auto=1` | 雙方由電腦操作，自動開始 |
| `speed=N` | 模擬倍速 |
| `me` / `them` | 搭配 `auto=1`；角色 id：`baobo`、`dada`、`jimmy`、`xiaobai` |
| `diff` | 搭配 `auto=1`；`easy`、`normal`、`hard` |
| `seed` | 亂數種子 |
| `online=1` | 開啟線上對戰畫面 |
| `room=房號` | 直接加入該房間；`me` 為預選角色 |
| `auto=1`（線上） | 進房自動準備，由電腦操作自己這一方 |
