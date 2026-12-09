# Udonarium Axe 全專案評析

截至 2026 年 12 月 2 日，上游最新正式版本為 11 月 30 日的 v1.83.0。以下以該版本的程式、手冊、發行設定及歷代版本說明作比較。最值得借鏡的三點是**把跑團時做過的事變成可編輯的戰報、讓地圖與角色遵守同一套規則，以及在斷線、換場和復原時照顧已完成的工作。** 這次核對了相關實作與設計，未重新跑完整測試矩陣或實測整場多人遊玩。[正式版本](https://github.com/Xelltis/udonarium_axe/releases/tag/v1.83.0) · [專案功能索引](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/features.md)

## 沿革與歸屬

原版 Udonarium 提供共享桌面、角色棋子、卡牌、骰子及聊天等基礎。Lily 的角色立繪差分、Cut-in、Buff 管理及圖片標籤有程式碼傳入 Axe。Axe 在此基礎遷到 Angular 22、擴充戰術和團後製作。Hotbar 的構思源自 Lycoris；實體桌屏的多方向閱讀與背景圖層由 okamichi 貢獻，卡面文字來自 synchro4351。這也解釋了為何判斷 Axe 的貢獻，應看它怎樣把已有能力延伸至整個遊戲流程。[上游沿革及署名](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/README.md#L99-L123)

## 開團與帶領新玩家

**玩家可把原有角色帶入新房，亦可找到屬於自己的工具。** v1.18 加入從 Cocofolia 棋子 JSON 等來源匯入角色，一併帶入 HP、MP、能力值、筆記及聊天指令集。v1.20 加了玩家工具列、手牌和隊伍共享視野；v1.21 把入房縮短為打開邀請連結。這些改動減少開團前抄寫數值、尋房和請 GM 代操作的時間。[角色匯入](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.18.0.md) · [玩家工具與手牌](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.20.0.md) · [邀請連結](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.21.0.md#L9-L25)

**功能多了，協助玩家找入口亦成為產品工作。** v1.83 把 88 個功能按情境整理，玩家可以搜尋、直接打開，或亮起原本的按鈕；GM、玩家等身分亦有各自的起步步驟。手機選單從桌面選單配置產生。假如新人知道自己要「擲骰」卻認不出工具列圖示，GM 可以讓他自己搜一次，亦可以指給他看原來入口在哪裏。[v1.83 功能搜尋及選單](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.83.0.md#L44-L54)

## 備團、演出及整理線索

- **同一張地圖適用多個劇情時段。** v1.75 的場景可選擇性套用天氣、光暗、迷霧、音樂、遊戲時段及旁白。GM 可以把村落由白天轉至夜襲而保留現有 BGM。劇本可從含標題的長文拆成段落、預先選說話者、私發指定玩家，並在 GM 畫面標出已發時間。這讓 GM 在開團前一次過準備，臨場仍可只發某一條線索。[v1.75 場景與劇本](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.75.0.md)
- **聊天記錄既是對話，也是玩家的筆記。** v1.63 可為證詞設個人書籤，或把關鍵判定加入共享書籤；玩家只能在自己的列表見到可閱讀的訊息。改寫的發言留有歷史。當玩家一小時後想翻查證詞，可以點回原來的發言，連上下文都保留。[v1.63 書籤、可見性及編輯歷史](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.63.0.md)
- **聲畫演出沿用桌上的素材。** BGM 播放清單可同步曲目，環境音可獨立疊加，換曲時雨聲仍可繼續。視覺小說模式能把指定聊天分頁當劇本，預設略過玩家閒聊，從發言者找角色立繪。v1.83 更可把同一角色的模型用到戰鬥特寫及小說模式，省去同一個 NPC 在不同視圖各配一次素材。[音樂與環境音](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/features/media.md#L3-L13) · [視覺小說如何讀劇本](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/features/visual-novel.md#L3-L20) · [v1.83 模型與演出](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.83.0.md#L13-L23)

## 戰術地圖和規則

**桌上看見的地形會影響可做的行動。** 移動可計入地形成本、敵人的控制區、不同移動方式和可停留的位置。程式把「進入的代價」「進入後要停下」「可否在該格結束」分開，容許同一格可通行卻不可停留。v1.80 的量尺同時顯示水平、垂直及直線距離；立體範圍按棋子由腳底至頭頂判定。v1.81 的下水道便是例子。水渠有移動代價及中毒效果，旁邊亦有乾路可達各房，GM 可自行修改這些規則。[移動計算](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/domain/tabletop/move/reachable-cells.ts#L20-L37) · [立體量尺與射程](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.80.0.md#L11-L33) · [下水道生成](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.81.0.md#L11-L19)

**規則自動化解決的是主持容易計錯的細節。** v1.41 把原有 Buff 管理擴展到實際更改數值，到期只還原當初變動的量，亦可在施術者或目標的手番倒數。v1.83 的範圍攻擊可共用同一次擲骰，再逐個套用敵人的防禦或弱點。玩家看得出哪些部分屬於全體共用的骰運，哪些差異來自個別敵人。[v1.41 Buff 還原及倒數](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.41.0.md) · [v1.83 逐目標結算](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.83.0.md#L56-L62)

## 多人協作、復原與私隱

**轉房或有人離線時，已有資料怎樣處理很重要。** v1.21 加入本機房間快照。v1.55 修正了入房途中唯一素材來源離線會令畫面卡住的情況。若其他人持有同一素材便轉向他們索取，沒有來源就結束等待；後加入的人亦會優先取得正在播放的音樂。v1.71 可記住本機開場房，入他人房前先收起本機場景和素材，入房失敗會重載已保存的開場房。普通房間存檔與自動快照不含音訊檔案本體；保存開場房才會一併保存本機已有的全部音訊。使用者需要知道這一點，才能選對備份方式。[v1.21 快照](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.21.0.md#L38-L50) · [v1.55 連線恢復](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.55.0.md#L23-L32) · [v1.71 開場房](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.71.0.md#L78-L84) · [不同存檔包含的素材](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/architecture/save-and-assets.md#L25-L32)

**私隱保證要看資料實際發給誰。** SkyWay 的一般私訊會同步到各座位，由介面決定誰可閱讀。仍列為 beta 的房間伺服器版只把私訊發給收發雙方，其他座位包括 GM 都收不到。v1.68 的伺服器可過濾 GM 筆記和暗骰等指定資料，但卡面圖檔仍可傳給所有人，隱藏的是圖片與該張牌的對應。v1.71 的「潛行」會在棋盤、先攻及射程等入口隱藏棋子，文件亦說明棋子資料仍可送達其他人。到 v1.83，特定封存骰子的骰值可只留在持有人瀏覽器，連 GM 也收不到。同樣在畫面上看不到，背後分別是介面、伺服器和持有人裝置三種做法。[兩種連線模式](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/README.md#L53-L70) · [伺服器所過濾的欄位](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.68.0.md#L91-L107) · [潛行的限制](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.71.0.md#L11-L21) · [封存骰值](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.83.0.md#L25-L29) · [私訊交付規則](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/architecture/permissions-and-i18n.md)

v1.79 更進一步處理間歇斷線。以往重連五次失敗就會停止，改後只要對方仍在房內便每 30 秒重試，參加者亦每 25 秒對照所持資料索引，持續出現差異便重取。加入房間時棋盤、棋子和聊天先到，即使素材尚在下載，玩家也可先接上遊戲。代價是新加入者可能要多等一會才看齊圖片和聽到音樂，連線面板會顯示進度。[v1.79 重連及同步優先次序](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.79.0.md#L11-L20)

## 回放與團後作品

**這是 Axe 最有特色的部分。** 聊天、骰子及棋盤操作可成為可讀事件；另存前後差異和定期快照以重建盤面。重播期間暫停網絡發送，退出時回到原來房間並重新同步。所以 GM 可以回看上一場移動經過，而同桌玩家的棋子不會因此被移動。刪節、調序、修訂台詞都可另存成新記錄，公開影片預設按公開視角呈現。v1.30 擴充影片時長、解像度和幀率，v1.33 再加入小說或台本的 Markdown。回放仍有缺口。記錄者斷線的一段無法補錄，各玩家個人鏡頭位置亦不屬記錄範圍。[回放資料與編輯](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/features/replay.md#L6-L22) · [重播的網絡隔離實作](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/application/replay/replay-playback.service.ts#L330-L374) · [v1.30 影片](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.30.0.md) · [v1.33 文字輸出](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.33.0.md) · [記錄缺口](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/features/replay-coverage.md#L67-L71)

## AI 與自動化

v1.80 把 AI 接到特定座位，可設唯讀或容許操作。v1.81 再讓外部 AI 應用程式接 GM 手番；v1.82 擴展到選曲、砌地圖和讀取存檔。值得借鏡的是現有座位的可見性及操作權仍生效。寫入留下操作歷史，AI 發言有標記，載入房間仍要有人在桌面確認；重建地圖也要等新圖完成才移走舊圖。v1.83 可以只向 AI 提供指定聊天分頁的事件。AI 作為窄用途助手，例如 GM 指定它只聽一個分頁，已可受惠於這套切分。官方文件未提供整場 AI 主持的劇情品質評估，本次也沒有測試其主持表現。[AI 的執行與紀錄](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/features/ai-link.md#L15-L42) · [v1.81 交接 GM 手番](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.81.0.md#L43-L52) · [v1.82 房間操作](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.82.0.md#L106-L115) · [v1.83 分頁篩選](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.83.0.md#L72-L81)

## 維護、測試與交付

- **同款 3D 棋子可共用幾何和貼圖。** 棋子使用同一模型，即使顏色、材質設定不同，仍可共用幾何和貼圖。只有遇到 VRM 角色才載入 VRM 讀取程式。這節省重複讀檔及保存同一份幾何的成本。每個活動角色的骨架、表情和物理仍有各自的更新成本，所以單一模型的匯入上限不能代表整間房的效能。[模型讀取與重用](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/features/models.md)
- **架構有具體用途。** 七個層次將遊戲規則、網絡／儲存、介面和應用組裝分開；ESLint 約束部分跨層依賴，架構文件亦列明測試例外及未強制檢查的邊界。以移動為例，平面可達範圍用獨立規則計算。同步物件按識別碼及類別提供變更訊號，介面可限定刷新範圍。這些做法比單看 Angular 版本更能說明改動價值。[架構與規則例外](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/architecture.md#L17-L40) · [地形移動計算](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/domain/tabletop/move/reachable-cells.ts#L63-L90) · [同步物件變更訊號](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/application/sync/object-change.service.ts#L95-L144)
- **載入成本有前後比較。** v1.55 官方記錄，舊版未入房已載入全部 336 套骰系，約 11 MB；改後先載入約 600 KB 共用部分，再按房間所用骰系載入。代價是某系統第一次擲骰可能稍等，普通聊天仍可立即送出。這是一個有定義情境及明確取捨的效能改良。[v1.55 初次載入數據](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.55.0.md#L11-L21)
- **測試及發行的範圍寫得清楚。** PR 流程包含格式、Lint、Angular 和直接 Vitest 的兩條單元測試路徑、應用及文件建置，MCP bridge 獨立檢查。完整 Playwright E2E 留給獨立執行，未列入每個 PR 的工作流。發行流程先跑 Lint 和測試，再用 semantic-release 出版；部署使用發行標籤。這些是可查的設定，此處沒有據此推論每次部署或每個瀏覽器都已通過測試。[PR 工作流](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/.github/workflows/ci.yml) · [Playwright 設定](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/playwright.config.ts) · [發行及部署](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/.github/workflows/release.yml#L39-L84)

本次從 v1.83.0 取出四組原有的純 TypeScript 單元測試，用本機 Jasmine 執行並補上等價的 `toHaveLength` 斷言。座位角色 9 項、回放事件 11 項、回放路線 20 項、事件合併 15 項，合共 **55 項全部通過**。其中包括同一玩家連續拖動可合併、不同玩家的移動須分開、合併後保留最早與最終位置。這批測試涵蓋規則層，沒有涵蓋真正的瀏覽器連線、整場回放或 GPU 表現。[座位角色測試](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/domain/peer/peer-role.spec.ts) · [回放事件測試](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/domain/replay/replay-event.spec.ts) · [路線測試](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/domain/replay/replay-route.spec.ts) · [事件合併測試](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/domain/replay/replay-coalescer.spec.ts)

## 建議 Axe 下一步優先改良的地方

1. **用多個獨立瀏覽器工作階段驗證會影響整桌人的操作。** 可在每次 PR 選跑三條短流程，包括玩家中途入房並補回棋子、房間伺服器的第三個座位收不到私訊、GM 在回放內倒帶時玩家的當前棋子保持原位。完整多瀏覽器測試可以另外排程。這樣能把每次 PR 的時間集中在跨端後果最大的改動。[現行 CI](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/.github/workflows/ci.yml) · [資料可見範圍](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/architecture/permissions-and-i18n.md) · [回放實作](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/application/replay/replay-playback.service.ts)
2. **在房間選擇及匯出時說清楚保證。** 建議在傳送私訊和選擇存檔方式的當刻，顯示這種連線模式由誰收到資料、這份備份會帶走多少首音樂及哪些需要另存。這兩項的精確定義在架構文件已有依據。[私訊交付](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/architecture/permissions-and-i18n.md) · [房間存檔與素材](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/architecture/save-and-assets.md)
3. **公開可重跑的房間效能數據。** 建議附上一個純 2D 房、一個重用同款模型的房，以及一個有多款 VRM 同時活動的房。在同一桌面及手機裝置記錄入房至可操作時間、拉動棋子時的幀時間，以及素材載入後的記憶體。這能回答 GM 實際關心的問題：在玩家的裝置上，再加幾個動態角色會否影響操作。以上為建議量度項目，並非本次測量結果。[v1.55 已有量度實例](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.55.0.md) · [3D 素材與動畫設計](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/docs/features/models.md)

**敘事團最值得看劇本、聊天書籤及回放編輯的銜接；戰棋團最值得看移動、立體射程及逐目標結算怎樣共用角色資料；維護 VTT 的開發者則可先讀素材斷線恢復、回放網絡隔離與舊存檔相容。** 實際採用時，另要留意多人連線模式與新舊版本配搭。v1.83 的伺服器模式需要配合 v1.7.0 或以上後端，舊版前端不能連新後端；SkyWay 則另有逐項舊版顯示差異。[v1.83 相容說明](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.83.0.md#L95-L106)
