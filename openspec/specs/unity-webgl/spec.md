# Unity WebGL 版（單人對電腦、線上 1v1）

## Purpose

定義 `unity/` 下的 Unity 6 WebGL 版。比賽模擬是網頁版 `src/sim/` 的 C# 移植（`unity/Assets/Scripts/Sim`，不引用 UnityEngine），以 60 Hz 決定性步進，與網頁版逐 tick 相同。選角、能力比較、倒數、HUD、結算與滑動軌跡由 WebGL 樣板 `unity/Assets/WebGLTemplates/WallRally/` 的 DOM 負責；場地、球員與落點圈由 Unity 繪製；球員是程式建模的 3D 低多邊形模型與骨架動畫（`unity/Assets/Scripts/View/Character*.cs`）。線上 1v1 由 `unity/deploy/worker.ts` 與 Durable Object `RoomDO`（`unity/deploy/room-do.ts`）提供房間，玩家以遊戲大廳 `game.yanchen.app` 的帳號登入，伺服器直接執行網頁版的 `RoomCore` 與模擬，協定與網頁版 `src/net/protocol.ts` 相同。部署在 `squash-unity.yanchen.app`，網頁版 `squash.yanchen.app` 不受影響。

## Requirements

### Requirement: 模擬與網頁版一致

C# 模擬 SHALL 與網頁版模擬在相同種子與相同輸入下產生相同結果；角色的速度、力量、準度、體力評分 SHALL 與網頁版 `ratingsOf` 相同。

#### Scenario: 人類失誤模擬的回球率相同

- **WHEN** 以種子 11、23、37、41、53、67 各跑 600 分的人類失誤模擬（`bash unity/tools/simreport/run.sh human 600` 與 `unity/tools/parity` 的 vitest）
- **THEN** 兩邊每個種子的 returnRate 完全相同

#### Scenario: 角色評分

- **WHEN** 執行 `bash unity/tools/simreport/run.sh test`
- **THEN** 包柏 8/5/6/5、達達 6/6/6/6、吉米 6/5/9/7、小白 4/9/5/7 的檢查通過

### Requirement: 拉拍擊球

玩家 SHALL 在畫面上按住並向外拖曳來擊球：拖曳方向決定擊球方向，拖曳越快球越快，拖曳越長球越高。畫面只顯示滑動軌跡，不顯示同心圓。擊球時 SHALL 喊出球種名稱，並有停頓與震動。

#### Scenario: 擊球模型測試

- **WHEN** 執行 `bash unity/tools/simreport/run.sh test`
- **THEN** 拉拍轉換為球種與力道、得分規則的測試全部通過

### Requirement: 單人比賽流程

頁面 SHALL 依序顯示選角與難度、雙方能力比較、倒數 3／2／1／開始！、一局比賽、結算。結算標題 SHALL 依觀看者顯示「你贏了」或「你輸了」，並提供再來一局與換角色。

#### Scenario: 打完一局

- **WHEN** 在 1440 或 390 寬度選角開始比賽並打到一方贏得該局
- **THEN** 顯示結算畫面，含比分與再來一局按鈕

### Requirement: 線上 1v1

頁面 SHALL 提供「線上對戰」：以遊戲大廳帳號登入後開房得到 4 碼房號，或輸入房號加入；雙方在房間選角並按準備後，顯示能力比較與倒數，打一局到結束，雙方看到相同的比分與結果，可再來一場或回到選單。雙方看到的名字是大廳帳號名稱。伺服器 SHALL 是權威方，決定軌跡、落點與比分；Unity 端以本地預測顯示自己的移動，收到快照後把畫面上的位置差以 90 ms 的時間常數指數收斂（擊球停頓結束後也一樣），每秒收斂量上限為球 12 m、球員 6 m；只有換分、換階段或差距超過 8 m 才直接校正。HUD SHALL 顯示以 ping／pong 量到的延遲。

#### Scenario: 雙方打完一局比分一致

- **WHEN** 一方在 1440 寬度開房、另一方在 390 寬度以房號加入，雙方準備後打到一局結束
- **THEN** 雙方結算畫面的比分互為對調、勝負相反

#### Scenario: 從大廳進入並看到對方大廳名字

- **WHEN** 兩個大廳帳號各自登入 `game.yanchen.app`，點「迴牆對決 Unity（測試版）」卡片進入，一方開房、另一方加入
- **THEN** 雙方房間與 HUD 顯示對方的大廳帳號名稱

#### Scenario: 對手離線

- **WHEN** 比賽中一方關閉分頁或斷網
- **THEN** 另一方在數秒內看到「對手離線」，可按「回到選單」回到選角畫面

#### Scenario: 快照解碼與網頁版一致

- **WHEN** 以 `SNAP_OUT=<檔案> npx vitest run --config unity/tools/parity/vitest.config.ts snapshot` 產生快照與後續輸入，再執行 `bash unity/tools/simreport/run.sh snapshot <檔案>`
- **THEN** C# 由 JSON 快照還原狀態後重播的每個 tick 與網頁版相同，輸出 `0 mismatched`

### Requirement: 大廳登入票證

線上對戰 SHALL 以大廳 SDK（`<lobbyOrigin>/sdk/yc-game-auth.js`）取得票證：`POST /api/rooms` 與 WebSocket 的 `hello` 都要帶一張新票證。伺服器 SHALL 以大廳公鑰驗 ES256 簽章，`aud` 必須是 `squash-unity`，`jti` 由 Durable Object `TicketLedger` 記錄、只能用一次；名字取自票證中的大廳帳號。`GET /api/config` 回傳 `lobbyOrigin` 與 `gameId`。單人對電腦不需要登入。

#### Scenario: 票證的遊戲代號

- **WHEN** 執行 `npx vitest run tests/ticket.test.ts`
- **THEN** `aud` 為 `squash-unity` 的票證通過，`aud` 為 `squash-online` 的票證被拒絕（「票證不是給這款遊戲的」）

#### Scenario: 開房必須帶票證

- **WHEN** 對 `POST /api/rooms` 送出 `{"ticket":"x"}`
- **THEN** 回應 401 與 `{"error":"票證格式錯誤"}`

#### Scenario: 未登入可以對電腦打

- **WHEN** 沒有登入大廳，直接開 `https://squash-unity.yanchen.app/` 選角開始
- **THEN** 可以打完一局並看到結算畫面

### Requirement: 直式畫面構圖

在直式視窗（例如 390×844）鏡頭 SHALL 自動找俯角與視角，使場地落在畫面高度 7%～86% 之間（HUD 下方）並填滿寬度；比賽中保留自動拉近拉遠，拉近倍率 SHALL 受限於兩位球員身形與球都留在畫面內；場地本身不放大。

#### Scenario: 390 寬度場地佔比

- **WHEN** 在 390×844 開始比賽並以背景色逐列量測場地高度
- **THEN** 發球時場地佔畫面高度約 76%，場地上緣位於 HUD 下方，兩位球員完整在畫面內

### Requirement: 前景球員只在擋住時淡化

球員模型 SHALL 預設不透明；只有球或落點圈的畫面位置落在球員身體範圍（扣掉下方 20% 腳邊），且比球員離鏡頭遠 0.4 m 以上時，球員淡化到 40% 不透明度，離開後恢復。

#### Scenario: 對打中多數時間不透明

- **WHEN** 以 `?auto=1&seed=7` 在 390×844 每 250 ms 截一張圖
- **THEN** 球員只在球或落點圈落在身後時呈半透明

### Requirement: 球員 3D 模型與骨架動畫

四位角色（包柏、達達、吉米、小白）SHALL 各有一個由程式產生的低多邊形 3D 模型（單一 SkinnedMeshRenderer、人形骨架、球拍掛在右手），髮型、髮色、膚色、衣服配色與體型取自 repo 內 `assets/art/players` 的像素圖，不使用外部模型或照片。骨架動畫 SHALL 涵蓋 idle、run、shuffle、swing_fore、swing_back、lunge、dive、serve、celebrate、dejected 十種狀態；擊球瞬間拍面中心 SHALL 位於球心，持拍手固定為右手、不鏡像。

每位角色臉上 SHALL 有兩個深色方塊眼睛（頭部空間 2.8×3.8 cm、離臉中線 5.5 cm），貼在所在的低多邊形臉部面片上，綁在頭骨隨頭轉動；背對鏡頭時被頭部擋住，球員淡化成半透明時也看不到背面的眼睛。

#### Scenario: 臉部特寫與比賽距離

- **WHEN** 執行 `"C:/Program Files/Unity/Hub/Editor/6000.3.4f1/Editor/Unity.exe" -batchmode -quit -projectPath unity -executeMethod WallRally.EditorTools.FaceReport.CommandLine -reportDir <資料夾> -logFile <資料夾>/face.log`
- **THEN** 每位角色輸出 `face-<id>.png`：上排近拍（正面、斜 -35°、側面、背面）正面與斜角看得到兩眼、背面看不到；下排把頭部縮到比賽鏡頭在 1440 寬（28 px）與 390 寬（14 px）時的大小，正面仍可分辨兩個深色點

#### Scenario: 擊球對位與跑步晃動

- **WHEN** 執行 `"C:/Program Files/Unity/Hub/Editor/6000.3.4f1/Editor/Unity.exe" -batchmode -quit -projectPath unity -executeMethod WallRally.EditorTools.RigReport.CommandLine -reportDir <資料夾> -logFile <資料夾>/rig.log`
- **THEN** `rig-report.txt` 中四位角色每種擊球（SwingFore、SwingBack、Lunge、Dive、Serve）拍面中心到球心距離的最大值為 0.0 cm，跑步頭部上下幅度約 3 cm，十種狀態都出現；每位角色輸出一張十種動作截圖 `rig-<id>.png`

### Requirement: 手機觸控

手機 SHALL 以單指操作：點地板移動、按住拉出去擊球；只追蹤第一根手指。頁面 SHALL 擋下捲動、雙指縮放、雙擊縮放與下拉重新整理（`overscroll-behavior: none`、畫布 `touch-action: none`）。手機橫放（橫向、高度 ≤ 500 px、粗指標）時 SHALL 顯示轉直式提示，可按「橫的照樣玩」關閉。

#### Scenario: iPhone 與 Android 裝置模擬

- **WHEN** 以 Playwright 的 iPhone 13 與 Pixel 7 裝置描述、CDP 觸控事件在 390×844 點地板、滑動擊球、雙指縮放、下拉
- **THEN** 每次觸控都送出成對的按下與放開、比賽中有揮拍與喊招式，`visualViewport.scale` 為 1、`scrollY` 為 0；橫放時出現提示，按下後消失

### Requirement: 部署版本可查

部署腳本 `unity/scripts/deploy-webgl.ps1` SHALL 把部署時的 git HEAD SHA 寫入 `version.txt`，頁面讀取後顯示於右下角。

#### Scenario: 正式站版本等於 main

- **WHEN** 從 main 部署後讀取 `https://squash-unity.yanchen.app/version.txt`
- **THEN** 內容等於 main 的 commit SHA
