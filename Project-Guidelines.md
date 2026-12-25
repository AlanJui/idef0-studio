# IDEF0 Studio 專案作業指引

## 操作介面 (UI) 規格定義

定義 `idef0-studio` 應用系統（App）之【操作介面】，定義【中/英名稱】使用之【辭彙】標準，作為開發、維護及與 AI 協作溝通之統一基準。

### 介面佈局總覽 (Layout Regions)

| 繁體中文命名   | 英文識別碼 (ID)      | 畫面位置         | 包含元件與功能職責                                                                                                                                                                          |
| :------------- | :------------------- | :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **工具列**     | `top-toolbar`        | 視窗最上方深色列 | 顯示 App 名稱及版本編號、儲存狀態，且以【按鈕】型態提供 App 可供使用之【功能】（亦可稱作：【指令】）。                                                                                      |
| **側邊欄**     | `left-sidebar`       | 視窗左側面板     | 供使用者瀏覽所欲塑模之 App 的「階層」、及【父子樹狀結構】。使用者亦可用於指定某一【作業】（A-0, A0, A1...），要求顯示其下之【子作業】；或是在同階層新增【作業】。                           |
| **畫布區**     | `canvas`             | 視窗中央核心區塊 | 本區包含：在頂部顯示的「畫布工具列」、中央的 IDEF0 圖表繪製區，以及在底部顯示的 ICOM 流之【圖例】說明                                                                                       |
| **畫布工具列** | `canvas-toolbar`     | 主畫布區頂端     | 提供圖表編輯控制：還原、重做、縮放檢視、匯出格式選單（Markdown + SVG）與單圖匯出按鈕。                                                                                                      |
| **屬性面板**   | `property-inspector` | 視窗右側面板     | 供瀏覽及編輯【作業】之各項【屬性】，如：【名稱】、【說明】（描述【作業】之功能）、【ICOM流】（包含 I：輸入、O：輸出、C：控制、M：機制）及【附註】（對於【作業】之補充說明、待辦工作備忘）。 |
| **狀態列**     | `status-bar`         | 視窗最底端細長列 | 用於顯示需與使用者溝通之訊息，如：App 檢核作業之 ICOM 流發現有錯，需向使用者回報錯誤為何之【訊息】。                                                                                        |

### 與 AI 協作指令規範

1. 下達介面修改指令時，請優先使用上述**繁體中文命名**或**英文識別碼**。
2. 建議在前端原始碼（HTML / JSX / CSS）的對應容器加上 `id` 或註解標記（如 `<!-- region: top-toolbar -->`），確保程式碼與規格書同步。

## YAML 規格檔（ui-layout.yaml）

結構化程度高，適合直接餵給 AI 作為系統提示詞（System Prompt）或專案設定檔。

```yaml
app_name: IDEF0 Studio (IDEF0 功能建模工作站)
url: https://grok.bot
language: zh-TW

ui_regions:
  - id: top-toolbar
    name_zh: 工具列
    name_en: Toolbar
    position: top
    description: 以【按鈕】型態顯示系統可供使用之【功能】
    components:
      - 應用程式標題與狀態標籤
      - 全域操作按鈕 (新建, 切換, 儲存, 匯入, 匯出, 語法說明, 編輯 YAML, 操作《系統規則》, 使用說明)

  - id: left-sidebar
    name_zh: 側邊欄
    name_en: Sidebar
    position: left
    description: 作業階層導覽與層級管理區
    components:
      - 模型中各【作業】的父子階層結構關係 (A-0, A0, A1)
      - 同層級的所有【子作業】

  - id: main-canvas
    name_zh: 畫布區
    name_en: Canvas
    position: center
    description: 核心圖表視覺化與互動繪製區
    sub_regions:
      - id: canvas-toolbar
        name_zh: 畫布工具列
        name_en: Canvas Tool Bar
        position: top-of-canvas
        components:
          - 歷史紀錄控制 (還原, 重做)
          - 視圖縮放控制 (放大, 縮小)
          - 圖表匯出控制 (Markdown + SVG 格式選單, 匯出按鈕)
      - id: diagram-viewport
        name_zh: 圖表繪製區
        name_en: Diagram Viewport
        position: center-of-canvas
        components:
          - IDEF0 功能方塊與 ICOM 箭頭連線
          - 底部圖例說明 (左 I 輸入, 右 O 輸出, 上 C 控制, 下 M 機制)

  - id: right-inspector
    name_zh: 屬性面板
    name_en: Property Inspector
    position: right
    description: 已被指定【作業】之【屬性】編輯區
    components:
      - I 輸入設定清單
      - O 輸出設定清單
      - C 控制設定清單
      - M 機制設定清單

  - id: bottom-status-bar
    name_zh: 狀態列
    name_en: Status Bar
    position: bottom
    description: 系統運行與驗證狀態提示列
    components:
      - 依功能執行結果，回饋予使用者之訊息
      - 繪圖檢核結果說明：通過/未通過項目及錯誤說明
```

## 細部元件規格清單

此清單將每個區域裡的按鈕、下拉選單與動態狀態都賦予了標準識別碼（ID），與 AI 溝通時，可用於指定修改單一按鈕或微調版面：

### 1. 工具列 (`top-toolbar`)

- **標題與狀態區 (`brand-status`)**
  - `app-title`: 應用程式名稱（「IDEF0 功能建模工作站」）
  - `save-badge`: 儲存狀態標籤（「未儲存變更」/「已儲存」）
- **全域操作按鈕群 (`global-actions`)**
  - `btn-new`: 新建
  - `btn-switch`: 切換（專案/模型切換）
  - `btn-save`: 儲存
  - `btn-import`: 匯入
  - `btn-export-all`: 匯出（全專案匯出）
  - `btn-syntax-help`: 語法說明
  - `btn-edit-yaml`: 編輯 YAML（開啟原始碼編輯器）
  - `btn-system-rules`: 操作《系統規則》
  - `btn-user-guide`: 使用說明

### 2. 側邊欄 (`left-sidebar`)

- **階層導覽樹 (`hierarchy-tree`)**
  - `node-a-minus-0`: 頂層環境圖節點（如 `A-0 系統背景`）
  * `node-a0`: 頂層分解圖節點（如 `A0 閩音詩詞MV產生器`）
  * `node-child-list`: 子功能節點清單（`A1`, `A2`...，支援展開/收合與點選切換）
- **側欄底部工具 (`sidebar-footer`)**
  - `btn-add-node`: 新增子節點按鈕（若有）

### 3. 畫布區 (`main-canvas`)

- **畫布控制列 (`canvas-toolbar`)**
  - `breadcrumb-nav`: 麵包屑導覽（顯示目前所在層級，如 `總覽 > A-0 系統背景`）
  - `btn-undo` / `btn-redo`: 還原 / 重做
  - `zoom-controls`: 縮放控制（放大、縮小、重置比例）
  - `select-export-format`: 匯出格式下拉選單（如 `Markdown + SVG`）
  - `btn-export-canvas`: 匯出按鈕（僅匯出當前畫布圖表）
- **圖表繪製區 (`diagram-viewport`)**
  - `idef0-box`: 功能方塊（顯示功能名稱與右下角節點編號）
  - `icom-arrows`: 四向箭頭與標籤（`I` 左輸入、`O` 右輸出、`C` 上控制、`M` 下機制）
  - `canvas-legend`: 底部方向圖例列（`左 I 輸入`、`右 O 輸出`、`上 C 控制`、`下 M 機制`）

### 4. 屬性面板 (`right-inspector`)

- **節點資訊區 (`node-meta`)**
  - `input-node-name`: 當前選取節點名稱編輯欄
- **ICOM 參數摺疊面板 (`icom-accordions`)**
  - `panel-input`: **I 輸入**清單（包含名稱欄位、來源/類型下拉選單、刪除按鈕 `btn-del-item`、新增按鈕）
  - `panel-output`: **O 輸出**清單
  - `panel-control`: **C 控制**清單
  - `panel-mechanism`: **M 機制**清單

### 5. 底部狀態列 (`bottom-status-bar`)

- `status-message`: 依功能執行結果，回饋予使用者之訊息
- `status-validation`: 規則驗證狀態（如 `系統規則正常` / 錯誤提示）

## 與 AI 溝通用提示詞（System Prompt）

開發/維護 App ，需與 AI 對話時，可仿照以下之對話範例，與 AI 溝通具體之需求：

```text
您現在是「IDEF0 功能建模工作站 (IDEF0 Studio)」的前端開發與 UI/UX 維護助手。
當您著手進行 App 功能新增/變更/除錯作業時，請嚴格遵守本專案在《操作介面定義》、《元件規格定義》所使用之【標準辭彙】，以確保我們之間的對話，具有相同的【認知】標準，達成有效之溝通：

【協作規則】
- 敝人提出新增/變更請求時，請您依據上述已定義之【標準辭彙】，只針對被提及之標的進行變更，而不要更動其他未提及標的。
- 變更結束時，亦請使用標準【標準辭彙】，說明您所執行變更之標的及作法。

煩請告知：「已了解 IDEF0 Studio 介面架構」，並準備好接收我的第一個修改指令：
```
