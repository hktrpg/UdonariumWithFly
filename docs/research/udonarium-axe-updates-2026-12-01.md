# Udonarium Axe 近期更新對 WithFly 的啟示

2026 年 12 月 1 日核對 Xelltis 的正式發行頁，最新版本為 11 月 30 日的 v1.83.0。以下抽查 v1.75、v1.80–1.83，與 WithFly 的 `hktrpg-main`（`4b843a96`）對照。比較依據是發行說明和源碼，未在多人房間重現問題或量度效能。[Axe 正式發行頁](https://github.com/Xelltis/udonarium_axe/releases) · [10 月比較筆記](udonarium-axe-updates-2026-10-27.md)

## 1. 香港街景升級外牆時，先保留原有建築

Axe v1.82 的 AI 地圖工具重新生成地圖時，會等新圖完成才移走上一張。WithFly 有一個可以直接應用這個做法的地方。從街景匯入面板替現有建築加外牆時，程式先找出並銷毀同名地形，再讀新素材和匯入模型。一般「追加模型」有獨立分支，會略過已存在的建築。[Axe v1.82 地圖重建說明](https://xelltis.github.io/udonarium_axe/release-notes/v1.82.0) · [本機匯入面板](../../src/app/component/streetscape-import/streetscape-import.component.ts) · [本機外牆替換流程](../../src/app/class/streetscape/orchestrator.ts)

**已驗證的失敗次序。** 在記憶體載入工作樹的外牆替換函式，用測試物件代替棋盤地形、檔案和模型匯入器。讀檔失敗、模型匯入失敗及讀檔期間收到取消這三種情況，舊建築的 `destroy()` 都已先被呼叫；前兩者回報警告，後者拋出取消。這次測試驗證了替換函式的行為。實際房間的畫面、持久儲存及其他玩家所見仍待測試。[受測函式及錯誤處理](../../src/app/class/streetscape/orchestrator.ts)

**建議優先處理。** 開始時記低舊地形的識別碼，待整幢樓的替代模型準備好，才換走對應物件。驗收可用一張有兩幢樓的測試圖，讓其中一份素材讀取失敗、另一份成功；前者應保留灰模，後者應只見一套新外牆。另測中途取消和重試，避免遺下半幢樓或重複模型。

## 2. 讓玩家按用途搜尋並開啟功能

Axe v1.83 可以用 `Ctrl+K` 搜尋功能、立即開啟，亦可選擇在畫面上標出原有按鈕。WithFly 的主選單已經有共用的名稱、面板及導覽識別碼，另有桌面、手機的分步導覽和訪客略過條件。可以用這些既有資料加入搜尋，先涵蓋主選單，以及 GM 常要教玩家找的幾個操作。[Axe v1.83 功能指南](https://xelltis.github.io/udonarium_axe/release-notes/v1.83.0) · [本機主選單定義](../../src/app/config/main-menu.def.ts) · [本機導覽步驟](../../src/app/class/guided-tour-steps.ts)

**建議第一版。** 例如搜尋「先攻」會找到戰鬥追蹤器，搜尋「存房」會定位到儲存入口。手機提供可點的搜尋掣。結果和執行時都沿用現有座位及開啟功能的條件，玩家找到結果後可直接操作。

## 3. 聊天指令按章節摺疊

Axe v1.83 讓玩家收起某個標題至下一個標題之間的指令，亦可一次展開全部，摺疊偏好留在該瀏覽器。WithFly 的聊天指令集已有文字過濾、逐行選單、鍵盤選取和變數代入。大量指令排成一列時，可以讓玩家把「探索」「戰鬥」「常用對白」分開收起。[Axe v1.83 聊天指令更新](https://xelltis.github.io/udonarium_axe/release-notes/v1.83.0) · [本機指令清單](../../src/app/component/chat-palette/chat-palette.component.html) · [本機選取及搜尋](../../src/app/component/chat-palette/chat-palette.component.ts) · [本機指令與變數解析](../../src/app/class/chat-palette.ts)

**建議第一版。** 保留舊指令的純文字和執行方式，標題只負責展開、收起。搜尋「急救」時，即使「探索」已收起，也應顯示命中指令。摺疊狀態可按角色識別碼留在本機，避免同名 NPC 共用顯示偏好。

## 4. 用現有光源把香港街景變成可跑團的夜市

Axe v1.82 的城鎮會把攤檔和長椅放在廣場邊、招牌放在店門旁，亦示範了入夜後仍可見的發光材質。v1.81 的村落在道路與河流交叉處放橋，空間不足便略去河流和水車。WithFly 已有日間、黃昏和夜間切換、天氣效果，以及可按環境暗度開啟的光源。可以借兩版的擺放規則，先讓 GM 為一小段街道安排裝飾，沿用這些光效。[Axe v1.82 城鎮與光照](https://xelltis.github.io/udonarium_axe/release-notes/v1.82.0) · [Axe v1.81 村落說明](https://raw.githubusercontent.com/Xelltis/udonarium_axe/v1.81.0/website/release-notes/v1.81.0.md) · [本機日夜](../../src/app/class/table-fx/day-night-atmosphere.ts) · [本機光源](../../src/app/class/table-fx/table-light.ts) · [本機天氣](../../src/app/component/game-table/weather-render.ts)

**建議原型。** 用旺角一段街做「夜市」佈置，讓 GM 指定攤檔位置，招牌／檔燈依暗度亮起；切到雨景時保留通道和玩家棋位。攤檔位置及款式標明是 GM 佈景，好讓使用者辨別哪些部分來自實際地圖。第一版可用既有點光源表現檔燈，另行評估自發光外牆是否值得改動烘焙流程。

## 5. 戰鬥先改善揀目標，再支援範圍結算

Axe v1.83 可用名單或鍵盤揀目標；範圍攻擊可共用同一個擲骰結果，再逐個套用防禦或弱點。WithFly 的戰鬥追蹤器已有可見參戰者名單和聚焦棋子的操作，範圍圖形也可跟隨棋子。[Axe v1.83 目標和範圍攻擊](https://xelltis.github.io/udonarium_axe/release-notes/v1.83.0) · [本機戰鬥追蹤器](../../src/app/component/combat-tracker/combat-tracker.component.ts) · [本機範圍圖形](../../src/app/class/range.ts)

**建議分兩步。** 先讓玩家在現有名單勾選今次行動的可見目標，提供清除選取及桌面鍵盤操作。之後針對有需要的規則系統，加「共用骰值、逐個結算」預覽。例如骰值同為 8，兩名目標防禦為 2 和 5，採用直接相減的規則時便分別顯示 6 和 3。驗收應包括隱藏敵人，以及多名玩家同時開啟追蹤器時，一個行動只套用一次。

## 6. 讓飛行高度影響量距和法術範圍

Axe v1.80 的量尺會同時顯示直線距離、水平距離和高度差。立體射程則測試棋子由腳底到頭頂之間有沒有碰到範圍，所以貼地的矮柱不會擊中從上面飛過的棋子。WithFly 的範圍標記已能跟隨棋子和高度，現有繪製器把範圍畫在平面上。兩點量尺可先沿用盤面的座標和高度，獨立於特定遊戲的命中規則。[Axe v1.80 立體射程與量尺](https://xelltis.github.io/udonarium_axe/release-notes/v1.80.0) · [本機範圍物件](../../src/app/class/range.ts) · [本機範圍繪製器](../../src/app/component/range/range-render.ts)

**建議第一版。** 在天橋與街面各放一隻棋子。當兩者水平相距 4 格、相差 3 格高，使用相同比例量度時，應顯示直線 5 格。可先做本機量度再考慮分享量線；分享時兩端都要對該玩家可見。第二階段才引入有高度的柱形範圍，用「地面敵人命中、正上方飛行敵人避過」驗收。

## 7. GM 貼劇本時分章，跑團時看已發位置

Axe v1.75 可按 `#` 或 `■` 標題拆分貼入的劇本，在 GM 畫面標示哪些段落已發及發送時間。WithFly 現有面板可發送整篇或選取文字，也可選擇發言身分，資料物件保存標題和內文。建議先讓 GM 預覽拆章結果才新增條目，另把發送標記記到實際發出的段落；只發出一段時，整章仍可繼續使用。[Axe v1.75 劇本文字](https://xelltis.github.io/udonarium_axe/release-notes/v1.75.0) · [本機劇本面板](../../src/app/component/scenario-text/scenario-text.component.ts) · [本機劇本資料](../../src/app/class/scenario-text.ts)
