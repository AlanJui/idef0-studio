# 功能解構工作臺 標準辭彙

本檔定義 `idef0-studio`（畫面名稱：功能解構工作臺）協作時使用的標準辭彙。畫面標籤照原文，含標點與書名號。

### 介面佈局總覽 (Layout Regions)

| 繁體中文命名                     | 英文識別碼 (ID)      | 畫面位置   | 包含元件與功能職責                                                                                                                                                                                     |
| :------------------------------- | :------------------- | :--------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **工具列**                       | `top-toolbar`        | 視窗最上方 | 顯示「IDEF0」「功能解構工作臺」與【工作目錄】路徑，並提供【新建】【切換】【儲存】【匯入】【製作《系統企劃書》】【型態清單】【編輯 YAML】【使用說明】。                                                 |
| **模型階層／指定階層之細部結構** | `left-sidebar`       | 視窗左側   | 標題為「模型階層」「指定階層之細部結構」。可點選圖層與本圖作業，並使用「新增作業」「查看介面清單」。                                                                                                   |
| **畫布區**                       | `main-canvas`        | 視窗中央   | 含畫布工具列、圖表繪製區、快速定位列，以及圖例「左 I 輸入」「右 O 輸出」「上 C 控制」「下 M 機制」。                                                                                                   |
| **畫布工具列**                   | `canvas-toolbar`     | 畫布區頂端 | 「↶ 復原」、圖層標題、「−」「適寬」「適頁」「＋」、格式選單、「匯出」。                                                                                                                                |
| **作業屬性**                     | `right-inspector`    | 視窗右側   | 標題為選取作業編號加「作業屬性」，例如「A0　作業屬性」「A1　作業屬性」。欄位為「名稱」「說明」「I 輸入」「O 輸出」「C 控制」「M 機制」「N 附註」，以及「套用修改」。說明欄下方不再顯示 ICOM 操作提示。 |
| **狀態列**                       | `status-bar`         | 畫布區下方 | 顯示回饋訊息，以及「本圖檢核」：「✓ 未發現差異」或「N 項提醒」，並可提供「補入上層」「分配至 …」「只在本層顯現」。                                                                                     |

回饋訊息顯示在畫布區下方既有的狀態列，不在工具列。現行畫面沒有另一條獨立的視窗最底端狀態列。尚未設定工作目錄時，工具列顯示「尚未設定工作目錄」。已設定時顯示瀏覽器能提供的工作目錄路徑。

### 與 AI 協作指令規範

1. 下達介面修改指令時，請優先使用上述**繁體中文命名**或**英文識別碼**。
2. 變更結束時，亦請使用同一套標準辭彙，說明所變更之標的及作法。

## YAML 規格檔（ui-layout.yaml）

結構化辭彙對照，供溝通時對齊畫面名稱。

```yaml
app_name: IDEF0 功能解構工作臺
url: https://idef0-studio.apps.grok.bot
language: zh-TW

ui_regions:
  - id: top-toolbar
    name_zh: 工具列
    name_en: Toolbar
    position: top
    description: 顯示應用名稱、工作目錄路徑與全域操作按鈕
    components:
      - 應用程式標題（IDEF0、功能解構工作臺）與工作目錄路徑
      - 全域操作按鈕（新建、切換、儲存、匯入、製作《系統企劃書》、型態清單、編輯 YAML、使用說明）
      - 「匯入」選單（MV産生器範例、訂單範例、匯入 YAML）

  - id: left-sidebar
    name_zh: 模型階層／指定階層之細部結構
    name_en: Sidebar
    position: left
    description: 圖層階層與指定階層之細部結構清單
    components:
      - 模型階層（A-0　系統概觀，以及 A0、A1 等圖層）
      - 指定階層之細部結構
      - 新增作業
      - 查看介面清單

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
          - ↶ 復原
          - 圖層標題（A-0 · 系統概觀，或其他圖層 · 作業分解）
          - 縮放（−、適寬、適頁、＋）
          - 格式選單（SVG、PNG、DOT、Graphviz、Markdown + SVG、Markdown + SVG（ZIP）、本層 YAML）
          - 匯出
      - id: diagram-viewport
        name_zh: 圖表繪製區
        name_en: Diagram Viewport
        position: center-of-canvas
        components:
          - IDEF0 功能方塊與 ICOM 箭頭連線
          - 快速定位（I 輸入、O 輸出、C 控制、M 機制、N 附註）
          - 底部圖例說明（左 I 輸入、右 O 輸出、上 C 控制、下 M 機制）

  - id: right-inspector
    name_zh: 作業屬性
    name_en: Activity Properties
    position: right
    description: 已選取功能的作業屬性編輯區
    components:
      - 名稱
      - 說明
      - I 輸入
      - O 輸出
      - C 控制
      - M 機制
      - N 附註
      - 套用修改
      - 進入子圖／分解作業
      - 刪除作業

  - id: status-bar
    name_zh: 狀態列
    name_en: Status Bar
    position: bottom-of-canvas
    description: 畫布下方既有訊息區。顯示回饋訊息與本圖檢核。
    components:
      - 回饋訊息（例如：本機已暫存、修改尚未套用、已放棄欄位修改）
      - 本圖檢核結果（✓ 未發現差異／N 項提醒）
      - 補入上層、分配至、只在本層顯現
```

## 細部元件規格清單

此清單將每個區域裡的按鈕、選單與畫面文字賦予標準識別碼（ID），溝通時可用於指定單一標的：

### 1. 工具列 (`top-toolbar`)

- **標題與工作目錄區 (`brand-status`)**
  - `app-title`: 應用程式名稱（「IDEF0」「功能解構工作臺」）
  - `work-directory`: 工作目錄路徑。尚未設定時顯示「尚未設定工作目錄」。已設定時顯示瀏覽器能提供的路徑
- **全域操作按鈕群 (`global-actions`)**
  - `btn-new`: 新建
  - `btn-switch`: 切換
  - `btn-save`: 儲存
  - `btn-import`: 匯入
  - `btn-import-mv`: MV産生器範例
  - `btn-import-order`: 訂單範例
  - `btn-import-yaml`: 匯入 YAML
  - `btn-proposal`: 製作《系統企劃書》
  - `btn-type-list`: 型態清單
  - `btn-edit-yaml`: 編輯 YAML
  - `btn-user-guide`: 使用說明

工具列由左至右：【新建】【切換】【儲存】【匯入】【製作《系統企劃書》】【型態清單】【編輯 YAML】【使用說明】。

### 2. 模型階層／指定階層之細部結構 (`left-sidebar`)

- **模型階層 (`hierarchy-tree`)**
  - `node-a-minus-0`: 頂層環境圖節點（`A-0　系統概觀`）
  - `node-a0`: 頂層分解圖節點（如 `A0　…`）
  - `node-child-list`: 子圖節點清單（`A1`、`A2`…）
  - `hierarchy-issue-count`: 「分解圖共 N 項提醒」
- **指定階層之細部結構 (`diagram-activity-list`)**
  - `activity-list`: 指定階層之細部結構清單
  - `btn-add-node`: 新增作業
  - `btn-interface-list`: 查看介面清單

### 3. 畫布區 (`main-canvas`)

- **畫布工具列 (`canvas-toolbar`)**
  - `btn-undo`: ↶ 復原
  - `canvas-title`: 圖層標題（`A-0 · 系統概觀`，或其他圖層 `· 作業分解`）
  - `zoom-controls`: 「−」「適寬」「適頁」「＋」
  - `select-export-format`: 格式選單（`SVG`、`PNG`、`DOT`、`Graphviz`、`Markdown + SVG`、`Markdown + SVG（ZIP）`、`本層 YAML`）
  - `btn-export-canvas`: 匯出
- **圖表繪製區 (`diagram-viewport`)**
  - `idef0-box`: 功能方塊（顯示功能名稱與節點編號）
  - `icom-arrows`: 四向箭頭與標籤（`I` 左輸入、`O` 右輸出、`C` 上控制、`M` 下機制）
  - `quick-jump`: 快速定位（`I 輸入`、`O 輸出`、`C 控制`、`M 機制`、`N 附註`）
  - `canvas-legend`: 底部方向圖例列（`左 I 輸入`、`右 O 輸出`、`上 C 控制`、`下 M 機制`）

### 4. 作業屬性 (`right-inspector`)

- **節點資訊區 (`node-meta`)**
  - `panel-title`: 選取作業編號加「作業屬性」，例如「A0　作業屬性」「A1　作業屬性」。A-0 圖顯示「A0　作業屬性」
  - `input-node-name`: 名稱
  - `input-node-desc`: 說明
  - 說明欄下方不再顯示「每列一項。型態從清單選擇。也可從選單插入本圖與上層的編號流程。同名輸出自動接到輸入或控制。通道只在本層顯現，分支要指定上層編號。」
- **ICOM 與附註 (`icom-fields`)**
  - `panel-input`: **I 輸入**
  - `panel-output`: **O 輸出**
  - `panel-control`: **C 控制**
  - `panel-mechanism`: **M 機制**
  - `panel-note`: **N 附註**
  - `btn-icom-up`、`btn-icom-down`：↑ 上移、↓ 下移，同欄有多列時顯示
  - `btn-apply`: 套用修改
  - `btn-enter-child`: 進入子圖／分解作業
  - `btn-delete-activity`: 刪除作業

未選取功能時，右欄顯示「請選取一個活動方塊。」未套用就切換時，提示「請先按右欄「套用修改」。若要放棄修改，請按 Esc。」

### 5. 狀態列 (`status-bar`)

- `status-message`: 回饋訊息，依執行結果顯示（例如「本機已暫存」「修改尚未套用」「已放棄欄位修改」「請另存專案」「已開啟 …」「已另存 …」「已下載 …」「已取得工作目錄，imgs 已就緒」）
- `audit-title`: 本圖檢核
- `audit-result`: 「✓ 未發現差異」或「N 項提醒」
- `btn-fix-parent`: 補入上層
- `btn-fix-assign`: 分配至 …
- `btn-local-only`: 只在本層顯現

## 協作辭彙

修改介面時，使用本檔已定義的繁中名稱或英文識別碼。只針對被提及之標的進行變更。畫面標籤照原文。

## 開發與交付

- 專案目標與優先順序見[系統發展計畫 v0.2](系統發展計畫%20v0.2.md)。代理作業依 AGENTS.md，介面命名依本檔，模型與檔案行為依[系統設計規格](系統設計規格.md)。發現差異時記錄現況及預期行為。
- 新文件統一使用「作業」「作業方塊」「作業屬性」「畫布區」「型態」。引用現行介面時保留原文。階層表示上下從屬關係，圖層表示目前查看的圖，子圖表示指定作業的分解圖。
- 修改資料規則時同步補上舊檔相容與異常案例。提交前執行 README 所列驗證，回報變更範圍、測試結果、已知限制及後續項目。
- 回覆用繁體中文。只有使用者合併 PR。未獲「請重新發布」或「敬請重新發布」時，不重新發布。
