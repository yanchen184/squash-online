# characters Specification

## Purpose

四位可選角色的名冊、選角畫面與線上同步。名冊在 `src/game/characters.ts`，選角元件在 `src/ui/characterPicker.ts`，單機接線在 `src/main.ts`，線上接線在 `src/online/controller.ts` 與 `src/net/room.ts`。角色只影響畫面表現（動作幅度、sprite），不改模擬，同一份輸入的模擬結果與角色無關。

## Requirements

### Requirement: 角色名冊

名冊 SHALL 只有四位角色，依序為 `baobo` 包柏（速度型）、`dada` 達達（全能型）、`jimmy` 吉米（控球型）、`xiaobai` 小白（力量型），各有名字、打法標籤、一句打法說明與代表色。預設角色 SHALL 為 `dada`。`kai`、`mira` SHALL NOT 出現在名冊、選角畫面或設定值中。

#### Scenario: 非名冊 id

- **WHEN** localStorage 或網址參數 `?player=` 的角色是 `kai`
- **THEN** 忽略該值，沿用已存設定或預設 `dada`

### Requirement: 選角畫面

「對戰 AI」SHALL 先顯示選角畫面，再進難度選擇；教學結束的「開始對戰」也進選角畫面。每張卡片顯示像素頭像（該角色 `idle` 正面第 0 幀，最近鄰放大）、名字、打法標籤與說明。卡片為 radio group，可點、可觸控、可用方向鍵切換；選定的角色存進設定，下次預設選它。直式與橫式手機畫面 SHALL 讓四張卡片與「下一步」都在視窗內。

#### Scenario: 選角後開打

- **WHEN** 在選角畫面點「小白」、「下一步」、「普通」
- **THEN** `window.__wallrallyArt.characters[0]` 為 `xiaobai`，`characters[1]` 為另外三位之一

#### Scenario: 手機直式與橫式

- **WHEN** 以 Pixel 7 直式或橫式開啟選角畫面
- **THEN** 四張卡片與「下一步」都在視窗內，點卡片即選定

### Requirement: AI 對手角色

單機對戰、發球機練習與教學 SHALL 讓自己用選定的角色，對手從另外三位隨機挑一位；網址參數 `?opponent=` 可固定對手（須是名冊內、且不同於自己的角色）。

#### Scenario: 不會撞同一位

- **WHEN** 自己選 `jimmy` 開始對戰
- **THEN** 對手是 `baobo`、`dada`、`xiaobai` 其中一位

### Requirement: 缺圖可玩

還沒有幀表的角色 SHALL 仍可選、可玩：選角卡片顯示代表色剪影；遊戲內改用 `kai` 幀表，開發模式在 console 警告一次。有幀表但缺部分狀態的角色依 art-render「缺幀退回同角色最接近狀態」退回。新角色只要加入 `assets/art/players/<id>.json` 與對應圖檔即自動登記，不需改程式。

#### Scenario: 只有 idle 的角色

- **WHEN** 角色幀表只有 `idle`，球員揮拍
- **THEN** 顯示該角色自己的 `idle` 幀，不顯示其他角色的幀，console 沒有錯誤

### Requirement: 像素角色渲染

像素角色的貼圖 SHALL 用最近鄰取樣、不產生 mipmap。幀表未指定 `pixelsPerMeter` 時，像素角色用每公尺 152 px，舊幀表（`kai`、`mira`）用每公尺 126 px；腳底錨點對齊陰影中心。

#### Scenario: 場上大小

- **WHEN** 像素角色與舊幀表角色同場
- **THEN** 兩人站姿高度相近，陰影都在腳底

### Requirement: 線上選角同步

線上房間的每位玩家 SHALL 在大廳各自選角，送出 `{ t: 'pick', character }`；進房時自動送出上次選的角色。伺服器只接受名冊內的 id，已按「準備」或比賽開始後不接受換角。大廳訊息的每個座位帶 `character`，`start` 訊息帶 `characters`（依座位），雙方用它畫兩邊球員。協定版本為 3。

#### Scenario: 雙方不同角色

- **WHEN** 房主選 `xiaobai`、訪客選 `jimmy`，兩人準備
- **THEN** `start` 的 `characters` 為 `['xiaobai', 'jimmy']`，雙方畫面上兩位球員分別是小白與吉米

#### Scenario: 準備後鎖定

- **WHEN** 玩家已按準備後送出 `pick`
- **THEN** 伺服器不改該座位的角色
