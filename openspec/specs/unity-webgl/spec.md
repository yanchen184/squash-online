# Unity WebGL 版（單人對電腦、線上 1v1）

## Purpose

定義 `unity/` 下的 Unity 6 WebGL 版。比賽模擬是網頁版 `src/sim/` 的 C# 移植（`unity/Assets/Scripts/Sim`，不引用 UnityEngine），以 60 Hz 決定性步進，與網頁版逐 tick 相同。選角、能力比較、倒數、HUD、結算與滑動軌跡由 WebGL 樣板 `unity/Assets/WebGLTemplates/WallRally/` 的 DOM 負責；場地、球員與落點圈由 Unity 繪製。線上 1v1 由 `unity/deploy/worker.ts` 與 Durable Object `GuestRoomDO`（`unity/deploy/guest-room-do.ts`）提供訪客房間，伺服器直接執行網頁版的 `RoomCore` 與模擬，協定與網頁版 `src/net/protocol.ts` 相同。部署在 `squash-unity.yanchen.app`，網頁版 `squash.yanchen.app` 不受影響。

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

頁面 SHALL 提供「線上對戰」：輸入暱稱後開房得到 4 碼房號，或輸入房號加入；雙方在房間選角並按準備後，顯示能力比較與倒數，打一局到結束，雙方看到相同的比分與結果，可再來一場或回到選單。這一回合不需要登入，身分是瀏覽器分頁內的訪客代號。伺服器 SHALL 是權威方，決定軌跡、落點與比分；Unity 端以本地預測顯示自己的移動，收到快照後把畫面上的位置差以 90 ms 的時間常數指數收斂（擊球停頓結束後也一樣），每秒收斂量上限為球 12 m、球員 6 m；只有換分、換階段或差距超過 8 m 才直接校正。HUD SHALL 顯示以 ping／pong 量到的延遲。

#### Scenario: 雙方打完一局比分一致

- **WHEN** 一方在 1440 寬度開房、另一方在 390 寬度以房號加入，雙方準備後打到一局結束
- **THEN** 雙方結算畫面的比分互為對調、勝負相反

#### Scenario: 對手離線

- **WHEN** 比賽中一方關閉分頁或斷網
- **THEN** 另一方在數秒內看到「對手離線」，可按「回到選單」回到選角畫面

#### Scenario: 快照解碼與網頁版一致

- **WHEN** 以 `SNAP_OUT=<檔案> npx vitest run --config unity/tools/parity/vitest.config.ts snapshot` 產生快照與後續輸入，再執行 `bash unity/tools/simreport/run.sh snapshot <檔案>`
- **THEN** C# 由 JSON 快照還原狀態後重播的每個 tick 與網頁版相同，輸出 `0 mismatched`

### Requirement: 直式畫面構圖

在直式視窗（例如 390×844）鏡頭 SHALL 自動找俯角與視角，使整個場地落在 HUD 下方並填滿寬度，比賽中保留自動拉近拉遠；場地本身不放大。

#### Scenario: 390 寬度場地佔比

- **WHEN** 在 390×844 開始比賽
- **THEN** 場地上緣位於 HUD 下方，場地左右邊緣貼近畫面左右

### Requirement: 部署版本可查

部署腳本 `unity/scripts/deploy-webgl.ps1` SHALL 把部署時的 git HEAD SHA 寫入 `version.txt`，頁面讀取後顯示於右下角。

#### Scenario: 正式站版本等於 main

- **WHEN** 從 main 部署後讀取 `https://squash-unity.yanchen.app/version.txt`
- **THEN** 內容等於 main 的 commit SHA
