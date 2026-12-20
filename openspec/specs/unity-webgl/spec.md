# Unity WebGL 版（第一回合：單人對電腦）

## Purpose

定義 `unity/` 下的 Unity 6 WebGL 版。比賽模擬是網頁版 `src/sim/` 的 C# 移植（`unity/Assets/Scripts/Sim`，不引用 UnityEngine），以 60 Hz 決定性步進，與網頁版逐 tick 相同。選角、能力比較、倒數、HUD、結算與滑動軌跡由 WebGL 樣板 `unity/Assets/WebGLTemplates/WallRally/` 的 DOM 負責；場地、球員與落點圈由 Unity 繪製。部署在 `squash-unity.yanchen.app`，網頁版 `squash.yanchen.app` 不受影響。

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

### Requirement: 部署版本可查

部署腳本 `unity/scripts/deploy-webgl.ps1` SHALL 把部署時的 git HEAD SHA 寫入 `version.txt`，頁面讀取後顯示於右下角。

#### Scenario: 正式站版本等於 main

- **WHEN** 從 main 部署後讀取 `https://squash-unity.yanchen.app/version.txt`
- **THEN** 內容等於 main 的 commit SHA
