# Udonarium Axe 更新及可借鑑方向

查核日期：2026-10-27（Asia/Taipei）。研究對象：[zeteticl/udonarium_axe](https://github.com/zeteticl/udonarium_axe)，預設分支 `main`，查核時 HEAD 為 [`77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa`](https://github.com/zeteticl/udonarium_axe/commit/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa)，commit 日期 2026-10-26 07:49:30 UTC（台北 15:49:30），版本 `1.71.1`。本文是文件及程式碼結構研究，沒有執行 Axe、測試多人同步、驗證效能數據或修改應用程式。

## 先釐清分支關係

GitHub API 確認 `zeteticl/udonarium_axe` 是 `Xelltis/udonarium_axe` 的 fork，`parent` 與 `source` 都指向 Xelltis。zeteticl 這份 repo 建立時間為 2026-10-27；cross-fork compare 的結果是 `identical`、ahead 0、behind 0，因此查核時兩邊 main 相同，沒有這個 fork 獨有的 main 更新。不要把整份 Axe 上游成果說成 zeteticl 新增。查核時 zeteticl 的 Releases 列表為空；Xelltis 最新正式 release 是 [v1.71.1，2026-10-26](https://github.com/Xelltis/udonarium_axe/releases/tag/v1.71.1)。來源：[fork metadata](https://api.github.com/repos/zeteticl/udonarium_axe)、[cross-fork compare](https://api.github.com/repos/zeteticl/udonarium_axe/compare/main...Xelltis:udonarium_axe:main)、[zeteticl releases API](https://api.github.com/repos/zeteticl/udonarium_axe/releases)、[Xelltis latest release API](https://api.github.com/repos/Xelltis/udonarium_axe/releases/latest)。

README 將系譜列為 Udonarium（TK11235）→ Udonarium Lily（entyu）→ Udonarium Axe（SavageChieftain / Xelltis）。Lily 的立繪差分、Cut-in、buff/debuff、圖片標籤等有程式碼繼承；Lycoris 是 hotbar 的構想來源，README 明說沒有繼承其程式碼。Axe 亦整合 okamichi 的卓上多方向顯示／背景層，以及 synchro4351 的卡面文字。來源：[固定 HEAD 的 README](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/README.md)。

## 整體判斷

值得研究。Axe 的方向已經超越 Udonarium 的個別功能補丁：一方面重做 Angular／狀態更新及模組邊界，一方面補上 GM 工作流程、戰術地圖、角色匯入、房間復原、回放及輸出。對既有 Udonarium 分支，最實際的學習方式是抽取一個有明確邊界的流程，連同資料契約、失敗處理、舊版相容及測試一起研究；整棵合併的整合成本則要另行評估。這是研究者判斷，並非實測遷移結論。依據：[功能設計清單](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/features.md)、[架構說明](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/architecture.md)。

## 主要演進里程碑（挑選代表版本）

- **2026-06，v1.15／v1.18：建圖及角色遷入。** 地圖編輯器具圖層、筆刷、圖形、文字、印章、方格／六角格；角色匯入支援 Cocofolia JSON、角色保管所、角色表倉庫及 CharaXiv，連同能力值、資源、筆記與 chat palette 轉換。來源：[v1.15](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.15.0.md)、[v1.18](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.18.0.md)。
- **2026-07，v1.20／v1.21：玩家入口及房間復原。** PL toolbar、自有角色集中操作、扇形手牌、party 共享視野；邀請連結、自動保存及拖圖片建立棋子。來源：[v1.20](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.20.0.md)、[v1.21](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.21.0.md)。
- **2026-08 上旬，v1.24／v1.30／v1.33：卡牌玩法及戰報輸出。** 由圖片標籤組牌組、派牌／抽牌／棄牌及擲硬幣；回放影片提供 4K／60fps 及串流寫檔；之後加入 Markdown 小說／劇本輸出與結構化骰值記錄。來源：[v1.24](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.24.0.md)、[v1.30](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.30.0.md)、[v1.33](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.33.0.md)。
- **2026-08 下旬，v1.41／v1.46：把常用操作變成流程。** Buff 可實際改資源，按回合或指定角色手番倒數，到期返還實際改動量；10 格 × 5 頁 hotbar 將宏、特效、範圍、音效及視點集中。來源：[v1.41](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.41.0.md)、[v1.46](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.46.0.md)。
- **2026-09，v1.50／v1.58：戰術規則可設定。** 斜行計費、ZOC／近接群組、觸格事件、可變寬度迷宮；之後加入地面移動成本、陷阱／危險區、攀爬／游泳／爬行／飛行，以及可重組選單。來源：[v1.50](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.50.0.md)、[v1.58](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.58.0.md)。
- **2026-09，v1.55：效能與斷線修復。** BCDice 改按系統懶載入；缺少資源的來源離線時改找其他 peer，無來源便結束等待；資源清單只傳新加入者並合併頻密更新，優先下載正在播放的 BGM。文件亦報告圖片、字型、初始 UI 讀取量改善，但本文沒有重新量度。來源：[v1.55](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.55.0.md)。
- **2026-10 上旬，v1.60～v1.65：音樂、窄螢幕及會話整理。** 3D 擲骰、多播放清單、資源 slider；手機角色表／bottom sheet／刪除復原；環境音、分類音量、聊天搜尋；共享／個人書籤、發言編輯歷史；貼圖／reaction、角色頭頂對話、第一身迷宮及瀏覽器圖片編輯。來源：[v1.60](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.60.0.md)、[v1.62](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.62.0.md)、[v1.63](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.63.0.md)、[v1.64](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.64.0.md)、[v1.65](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.65.0.md)。
- **2026-10 中下旬，v1.66～v1.70：戰鬥進一步自動化及 server transport。** 交戰區、移動攔截、射線檢查、載具、水域、DJ deck；server transport beta 加入 Discord 身分、伺服器決定角色／擲骰及部分隱藏資料過濾；資源刪除防復活、操作員措施、系統通知路由、玩家刪自己素材。來源：[v1.66](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.66.0.md)、[v1.67](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.67.0.md)、[v1.68](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.68.0.md)、[v1.69](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.69.0.md)、[v1.70](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.70.0.md)。

## 最近四次更新

### v1.71.1 — 2026-10-26

工具鏈維護：YouTube player 與 Angular build 工具到 22.2.4，release note 特別提到 Web Worker 檔名區分修正。版本說明明言沒有畫面或操作變更。不要將它誇大為整套 Angular 所有相依套件均固定成 22.2.4，`package.json` 仍有部分 Angular 套件的範圍為 `^22.2.3`。來源：[release note](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.71.1.md)、[package.json](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/package.json)。

### v1.71.0 — 2026-10-26

- Stealth：GM、擁有者及同 party 可見；其他人的棋盤、inventory、手番、射程等入口一起排除。這只是顯示控制，文件明言房間資料仍到達所有人，光源及 GM 代角色發言亦不隱藏。
- Inventory：跨資料夾／分頁拖放、任意多層排序、資料欄位候選、列表搜尋、摺疊式 rich view、資源當前／最大值；避開「按住 slider 就意外改值」及拖曳與文字選取衝突。
- 手番：等待與稍後插入，處理返回原手番及避免開始手番的 buff 重複執行。
- Browser start room：指定此瀏覽器啟動房間；加入別人的房前先清理本地起始內容，失敗可回復。資源全數保存，避免本地資料帶進他人房間。
- 房間預設資源 slider、棋子圖片寬高分開；鍵盤焦點、對比、刪除確認、標籤溢出、離線卡牌／骰子／mask 等細節修復。

來源：[v1.71.0 release note](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.71.0.md)、[功能提交 ef2b8da](https://github.com/zeteticl/udonarium_axe/commit/ef2b8da78911ca4c48eebe796e9ab0ad5c1b2987)、[storage transaction 完成才答成功](https://github.com/zeteticl/udonarium_axe/commit/6bb99d2f3bffe8c96a77346f9446df1fcc837aa4)。

### v1.70.1 — 2026-10-24

針對載入資料到 HTML／SVG／CSS 顯示的邊界加強檢查，並限制效果顏色為有效顏色值。這是值得借鑑的輸入驗證題目；本文沒有做漏洞掃描，不能由 release note 推論沒有其他漏洞。來源：[v1.70.1 release note](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.70.1.md)。

### v1.70.0 — 2026-10-24

合併大格仍能把棋子放在內部小格；hotbar 一次重擲所持骰子；PL 可刪自己加入的圖片／音訊；圖片標籤可設個人可見。需分清清單隱藏與資料保密，不應單憑「自用」名稱推論檔案位元組不會傳到別人。來源：[v1.70.0 release note](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.70.0.md)。

## 值得學習的工程及產品做法

### 1. 先分清設定屬於誰

卓上顯示、2D／3D 個人視點、選單排列、hotbar、個人書籤、自動保存開關，保存在本機；房間規則與桌面資料才同步。這可避免一個人的顯示偏好改到遠端全體。房間規則逐欄 `Config → table → default` 解決；未設定與明確關閉有不同表示，避免新版本把舊房間行為一次改掉。建議先學這個資料所有權模型，再考慮抄 UI。來源：[features 的房間設定、個人視點與選單保存說明](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/features.md)。

### 2. 同一操作只保留一條執行路徑

`MENU_COMMANDS` 存固定 command key、角色條件與動作；`MenuLayout` 只存排列，FAB、GM／PL toolbar、hotbar 共用。`run()` 再檢查是否允許執行，避免只靠按鈕顯示與否。角色匯入也先轉 `ImportedCharacter` 再由 factory 建樹，沒有為每個來源重做角色建立流程。對既有分支，這兩個界面可作漸進整理樣板。來源：[features](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/features.md)。

### 3. 把「不會失去卓」做成完整流程

Snapshots 的基準排程是閒置 20 秒、由首次改動起最長等待 3 分鐘；但程式會依上次保存耗時調整：耗時至少 1 秒乘 3、至少 3 秒乘 6，因此不是所有房間都保證 3 分鐘內保存。文件列出保留 5 世代／合計 256MB，並使用手動保存相同 zip 格式、IndexedDB 保存及復原入口。近期 storage 修復處理 transaction 未完成、open 被拒絕、遲來的開啟結果及無回應。可學的核心是：保存何時算成功、失敗怎樣告知、加入別人的房間怎樣隔離、恢復怎樣不覆蓋更近狀態。上述容量及時間為程式／文件設定，並非本文實測保證。來源：[snapshotDelays 排程程式](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/features/room-archive/room-snapshot-schedule.ts)、[features](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/features.md)、[v1.71 commits](https://github.com/zeteticl/udonarium_axe/commits/main/)。

### 4. 性能改善先針對放大效應

值得追的不是框架版號，而是按 object id／alias 分派變更、`versionOf()`／`collectionOf()` 接 Signals、拖曳 transform 重用物件、畫面派生值變更才計算；網路則避免全員反覆廣播全清單、下載無限等待及播放中資源排最後。這類做法通常可獨立移植，但收益要以目前專案的 profiler／多人場景驗證。來源：[architecture](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/architecture.md)、[v1.55](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.55.0.md)、[features 同步基盤](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/features.md)。

### 5. 規則計算與畫面拆開，而且工具會執行邊界

架構分 `core / domain / infrastructure / application / ui / features / composition`；domain 不依賴 Angular／DOM，Canvas、Audio 等放 adapter，feature 交互依賴另有白名單。重點是 ESLint 檢查 import 方向，而非只寫一份架構文件。可以先在新模組套用純函數 domain + service + UI 邊界，未必要全面搬成同樣七層。來源：[architecture](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/architecture.md)、[ESLint 設定](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/eslint.config.ts)。

### 6. Replay 是更長期的差異化方向

記錄分語意事件、前後差分 patch、keyframe；拖曳合併事件；回放暫停網路輸出；編輯另存新版本。Markdown 與影片共用 storyboard，避免兩份輸出規則漂移。這可讓「跑完一團」接到戰報、小說、影片與紀念圖，但接觸同步、可見性、媒體、儲存、格式版本多個系統，建議先做輕量結構化事件記錄，再擴充完整回放。來源：[features 的 session log 設計](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/features.md)、[replay coverage](https://github.com/zeteticl/udonarium_axe/blob/main/docs/replay-coverage.md)。

## 對照目前 UdonariumWithFly：實際採納次序

以下對照來自本次讀取的工作樹（HEAD `4b843a96`），屬源碼／文件檢查，未重跑應用程式或測試。檢查範圍未見某項功能，不等於已證明整個 repo 完全沒有同類實作。優先級是本次建議。

### 優先：共用命令、匯入管道、聊天書籤

1. **共用命令入口，再做 Hotbar。** AXE 將 command 與 layout 分開；`MenuCommandService.run()` 會重驗 `offers()`。這可以作為整理多個選單、快捷鍵、手機工具列及未來 Hotbar 的共用介面。先做少量常用命令，避免先複製一套快捷列再回頭消除重複。這是應用內共用及角色檢查，不能代替網路／伺服器的授權邊界。來源：[menu command model](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/domain/ui/menu-command.ts)、[command runner](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/features/menu/menu-command.service.ts)。
2. **擴展現有 CCFOLIA 匯入，而非重寫。** 本地 [ccfolia-clipboard.ts](../../src/app/class/ccfolia-clipboard.ts) 已有 JSON 貼上／匯出。可借 AXE 的 `ImportedCharacter` 中介模型，把來源解析、欄位轉換、下載圖片、建立角色分開，之後才加入需要的服務。圖片取得失敗仍可匯入角色，並透過結果回報 `imageResolved`，值得保留。來源：[normalised model](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/domain/character/import/imported-character.ts)、[import service](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/application/character/character-import.service.ts)。
3. **個人／共享書籤。** 檢查範圍未見同類聊天書籤。可與現有劇本文字工具互補：個人記住線索，共享書籤標示章節或重要判定；列表必須按可讀聊天分頁篩選。AXE 的共享標記留在訊息上，個人標記留本機，並用索引維持已標記訊息集合，無須每次掃完整個長聊天紀錄。來源：[bookmark service](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/application/chat/chat-bookmark.service.ts)。

### 中期：回放、規則化移動及回合鉤子

4. **回放分階段做。** 本地 [undo.service.ts](../../src/app/service/undo.service.ts) 已有本地 undo/redo；這不等於可保存整場 session 的事件記錄。建議順序是事件記錄 → 章節／Markdown 戰報 → 隔離網路的盤面回放 → 影片。前後差分與 keyframe 會牽涉識別子、同步及舊資料格式，不宜先從影片按鈕做起。來源：[replay coverage](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/docs/replay-coverage.md)。
5. **路徑移動補規則，回合追蹤補事件。** 本地 [token-path-move.service.ts](../../src/app/service/token-path-move.service.ts) 已有途經點／動畫；[combat-tracker.ts](../../src/app/class/table-fx/combat-tracker.ts) 已有多 encounter、先攻、round、turnIndex、敗退略過。可借鑑的是範圍／最短路／實際路徑共用成本規則、分開「可以通過」及「可以停留」、狀態按回合倒數；不是新增另一個基礎回合追蹤器。來源：[reach algorithm](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/domain/tabletop/move/reachable-cells.ts)、[turn hooks](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/application/turn/turn-hooks.service.ts)。

### 選擇性參考：復原層及局部性能整理

6. **補未綁資料夾的復原層。** 本地 [folder-backup.service.ts](../../src/app/service/folder-backup.service.ts) 及 [folder-backup-layout.ts](../../src/app/service/folder-backup-layout.ts) 已有資料夾自動備份、共用媒體、多房間、4 個近期槽與 1／7／30 日快照。AXE 的瀏覽器快照可研究作未授予資料夾權限時的補充，不需要取代現有外部備份。
7. **按物件索引派送，先量度再改。** 本地 [tabletop.service.ts](../../src/app/service/tabletop.service.ts) 已有 alias cache，但仍有廣泛 `UPDATE_GAME_OBJECT` 訂閱。AXE 的 `ObjectChangeService` 用 identifier／alias listener Maps，再以 `versionOf()`／`collectionOf()` 接 Signals。可先針對拖曳或聊天長紀錄局部採用，本文沒有 benchmark，不能保證提升幅度。來源：[object-change service](https://github.com/zeteticl/udonarium_axe/blob/77a8def4eaa99cd1bfd81aa7c3fc2fc38109d0aa/src/app/application/sync/object-change.service.ts)。

**不列為新缺口：** 本地 [Jukebox.ts](../../src/app/class/Jukebox.ts) 已實作 fade／crossfade、soundboard；亦已有 Karma 與 Playwright 的 CI 設定。AXE 的 Angular 22／Zoneless／Vitest、完整戰棋／第一身／server transport 可以另外研究，但不應在未比較資料格式、相依套件及使用需求前整套合併。

## 不宜直接照搬或過度解讀

- **不是升 Angular 就會自然變快。** README 宣告 Angular 22、Zoneless、Signals；實際性能價值要分別看派送索引、memo、懶載入與網路策略。來源：[README](https://github.com/zeteticl/udonarium_axe/blob/main/README.md)、[architecture](https://github.com/zeteticl/udonarium_axe/blob/main/docs/architecture.md)。
- **顯示上的隱藏不是保密。** Stealth 明文保留全員收取房間資料；server transport beta 才對指定秘密資料做傳送過濾，而且卡面圖片位元組仍全員可收到，只隱藏哪張卡對應哪張圖的關係。來源：[v1.71](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.71.0.md)、[v1.68](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.68.0.md)。
- **第一身、完整視野／ZOC／載具、DJ deck 是高耦合功能。** 可以研究規則及互動，但對既有分支要先確定使用場景，避免為新奇效果帶入整套資料模型及依賴。這是整合成本推論，未做 port 實驗。來源：[v1.65](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.65.0.md)、[v1.66](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.66.0.md)、[v1.67](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/v1.67.0.md)。
- **文件列出手機支援仍不等於完整手機品質。** features 有窄版 shell、touch 長按、bottom sheet、44px 行高等設計，但 README 仍以 desktop Chrome 為建議環境，明說手機操作未充分支援。來源：[README](https://github.com/zeteticl/udonarium_axe/blob/main/README.md)、[features mobile](https://github.com/zeteticl/udonarium_axe/blob/main/docs/features.md)。
- **版本號多不代表成熟度已驗證。** 本次觀察到密集 release 與修復，但沒有執行 CI、測試負載、驗證多人互動或瀏覽器兼容，不能作穩定性背書。來源：[commit list](https://github.com/zeteticl/udonarium_axe/commits/main/)、[release notes index](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/index.md)。

## 資料衝突及研究限制

1. v1.68.0 的 website note／index 寫 2026-10-14，CHANGELOG 對應 heading 寫 2026-10-19；v1.66.0 note 寫 2026-10-13，index 寫 2026-10-12。本文對這兩版使用「10 月中下旬」概括，不擅自裁定正確日期。來源：[index](https://github.com/zeteticl/udonarium_axe/blob/main/website/release-notes/index.md)、[CHANGELOG](https://github.com/zeteticl/udonarium_axe/blob/main/CHANGELOG.md)。
2. 里程碑是抽樣閱讀代表版本；不是逐個歷史 commit 的完整審計。最近 main API 的 100 筆提交亦包括 merge、test、docs、release，不等於 100 個新功能。來源：[近期 commits API](https://api.github.com/repos/zeteticl/udonarium_axe/commits?per_page=100)。
3. 所列功能和參數是查核 HEAD 的第一手文件／程式庫資料；本文未聲稱功能運作已經過本地測試。移植之前應比較 UdonariumWithFly 現有實作，排除已具備功能，再選一個最小可驗證的改善。
