# Udonarium Axe 的即時 3D 模型有幾重？

2026 年 12 月 1 日，以 Axe v1.83.0 的文件和程式碼核對。**如果要在 WithFly 加入 3D，先做少量可重用的靜態道具較合適。** Axe 已展示配備 GPU 的電腦可流暢轉動起始房，但同一部電腦關掉硬件加速，幀率即跌至約五分之一。大量會同時移動的 VRM 角色會各自增加動畫工作，實際可容納多少，仍要用目標裝置和房間量度。[官方測試條件及數字](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/start/requirements.md#L19-L25) · [動畫模型的選用條件](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-layer.ts#L504-L517)

## 官方量度了甚麼

| 情境 | 官方結果 |
| --- | --- |
| Windows、16 執行緒、32 GB RAM、Chrome，在起始房轉動桌面，有 GPU 加速 | 60 FPS |
| 同一部機、同一操作，關掉圖形硬件加速 | 約 12 FPS |
| 上述測試的 Chrome 分頁記憶體；文件沒有按加速設定拆分 | 約 1.4–2.2 GB |
| 首次載入起始房，包括模型等資源 | 約 24 MB |

這組數字量度整個分頁。官方列出 4 核心以上、8 GB RAM 以上及開啟瀏覽器硬件加速為建議環境。文件未交代 GPU 型號、VRAM、模型數、紋理尺寸或同時播放的 VRM 數，因此無法從這組數字算出每個角色佔用多少，或預測手機的幀率。24 MB 是首次載入量，1.4–2.2 GB 是執行時分頁記憶體，兩者回答不同問題。[固定版本的官方環境要求及量度](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/start/requirements.md#L6-L25)

## 本機離線起始房實測

使用 v1.83.0 的官方發行包、全新 headless Chrome 工作階段及 1280 × 720 視窗，在這部配備 RTX 5070 Ti 的 Windows 電腦用預設畫質開啟起始房。資源從本機 HTTP 載入，封鎖對外連線。相機操作依照官方旋轉快捷鍵；另外核對旋轉前後的相機矩陣確有改變。[官方發行包](https://github.com/Xelltis/udonarium_axe/releases/tag/v1.83.0) · [官方桌面操作](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/manual/tabletop.md)

| 觀察項目 | 本機結果 |
| --- | --- |
| 起始房載入 | 共 145 個不同資源，按檔案大小去重合計 24.30 MiB。當中 9 個不同的 GLB 合計 15.06 MiB |
| 模型內容 | 這 9 個內置棋子的 mesh 合計 365,783 個三角形，GLB 內均沒有骨架或動畫剪輯。此數字按每個模型的 mesh 計一次，與每幀實際繪製的三角形數有別 |
| 持續轉鏡 | 每個瀏覽器動畫回呼送一次旋轉輸入，連做三段，每段約 4.2 秒。棋盤實際使用 WebGPU，每段有更新畫布紋理的回呼數折算為每秒 162.6、165.0、165.0 次。這是應用提交畫面的節奏，實體螢幕最終顯示的幀數未量度 |
| 靜置 | 轉鏡前觀察約 2.5 秒，錄得 0 次棋盤 WebGPU 畫布紋理更新。觀察只涵蓋這個沒有輸入的起始房片段 |
| 記憶體 | 最後一輪轉鏡後，Chrome 開發者協定報告頁面已用 JS heap 87.2 MiB。測試瀏覽器 3 個 renderer 進程的 Windows working set 相加為 956 MiB，可能重複計算共用頁，亦不包含獨立 GPU 進程。分頁總 RAM 及專用 VRAM 未獨立量度 |

起始房的模型組合可直接從發行包的 `assets/models/pieces` 核對。此輪未測多個 VRM 同時活動、多人連線或手機。多人房會分享模型素材給參加者，因此本機 15.06 MiB 的模型檔合計也不能預測每位玩家的實際傳輸量或加入時間。[內置棋子模型目錄](https://github.com/Xelltis/udonarium_axe/tree/v1.83.0/src/assets/models/pieces) · [Axe 模型分享說明](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/release-notes/v1.77.0.md)

## 靜態道具與可動角色的差別

- **靜態、相同外觀的道具可以合批。** 同一模型的重複副本可以按組成它的 mesh，用 Three.js 的 `InstancedMesh` 一起繪製。例如同一張街檔枱放十次，可共用幾何和材質；十款各異的建築所能重用的部分會較少。合批可減少繪圖提交，每個可見副本佔據的像素及需要處理的三角形仍會累加。[選擇合批或獨立繪製](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-layer.ts#L475-L516) · [建立 InstancedMesh](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-layer.ts#L612-L645)
- **有動畫剪輯、表情形變等的模型會建立獨立副本。** 每個副本複製骨架並擁有自己的動畫控制器，走動和動作期間會更新動畫與骨骼，VRM 的頭髮、衣物擺動亦可增加逐幀工作。角色完全靜止、只有待機動作、行動中三種狀態對應不同更新節奏；降低動態效果亦會停下擺動。據此推斷，十個同時行動的 VRM，會比十個合批的靜態路障帶來更多 CPU 動畫工作。兩者的 FPS 差距未經這項源碼對照量度。[獨立骨架及控制器](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-layer.ts#L665-L688) · [動畫、形變與擺動的更新](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-actor.ts#L239-L281)
- **首次讀取、重複放置與切場有不同成本。** 模型讀取中的工作會合併，同來源及動作組合可沿用已解碼結果；改外觀的變體可共享幾何、紋理，另建材質。模型離開畫面清單後，已解碼模型約保留兩分鐘，之後清理可釋放的資源。這段寬限期方便來回切場，但大型場景切走後用量未必即時回落。VRM 及壓縮素材解碼器按所需格式載入。[重用及合併載入](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-layer.ts#L690-L709) · [快取時限](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-layer.ts#L195-L198) · [回收及共享資源](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-layer.ts#L528-L568) · [按需載入解碼器](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/three-kit/held-model-reader.ts#L47-L59)

## 哪些設定最直接

- **每個匯入模型最多 10 MiB、200,000 個三角形。** 兩項限制分別檢查。模型大小是檔案位元組，紋理解碼後還會佔用圖形記憶體；房內可同時有多個模型。做 VRoid 角色時，官方手冊建議在輸出時降低紋理解像度。[大小常數](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/core/storage/file-archiver.ts#L44-L51) · [三角形上限](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/core/storage/gltf-facts.ts#L1-L9) · [匯入檢查](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/core/storage/file-archiver.ts#L448-L462) · [官方模型手冊](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/manual/models.md#L3-L12)
- **個別玩家可以選「輕」畫質。** 這檔關掉投影和泛光，使用簡化材質，並停播待機動畫。行動中的角色仍可播放動作。「標準」保留最多兩盞投影燈，「高」最多四盞，兩檔均開天空投影及泛光。官方手冊也說明，桌面模型只在使用 3D 繪製的桌面呈現。[畫質設定表](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/table-3d-quality.ts#L31-L70) · [待機與行動的判斷](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/src/app/infrastructure/table-3d/model-actor.ts#L247-L264) · [模型顯示條件](https://github.com/Xelltis/udonarium_axe/blob/v1.83.0/website/manual/models.md#L1-L9)

對 WithFly，可先保留香港街景現有的 **2.5D 烘焙**，選一款重複出現的道具試即時 3D；可動角色則另設開關。比較同一盤面的原有烘焙版、靜態實例版和多角色動畫版，分開記首次可操作時間、轉鏡幀時間、分頁 RAM 及 GPU 記憶體，才可判斷代價落在素材解碼、畫面還是動畫。這是建議的驗證方法。[WithFly 現有模型匯入](../../src/app/class/terrain-model/model-terrain-import.ts) · [WithFly 的烘焙](../../src/app/class/terrain-model/ortho-bake.ts)
