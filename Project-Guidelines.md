# 功能解構工作臺 標準辭彙

本檔定義 `idef0-studio`（畫面名稱：功能解構工作臺）協作時使用的標準辭彙。畫面標籤照原文，含標點與書名號。

### 介面佈局總覽 (Layout Regions)

| 繁體中文命名 | 英文識別碼 (ID) | 畫面位置 | 包含元件與功能職責 |
| :----------- | :-------------- | :------- | :----------------- |
| **工具列** | `top-toolbar` | 視窗最上方 | 顯示「IDEF0」「功能解構工作臺」與狀態文字，並提供【新建】【切換】【儲存】【匯入】【製作《系統企劃書》】【型態清單】【編輯 YAML】【使用說明】。 |
| **模型階層／本圖功能** | `left-sidebar` | 視窗左側 | 標題為「模型階層」「本圖功能」。可點選圖層與本圖功能，並使用「＋ 新增功能」「查看介面清單」。 |
| **畫布區** | `canvas` | 視窗中央 | 含畫布工具列、圖表繪製區、快速定位列，以及圖例「左 I 輸入」「右 O 輸出」「上 C 控制」「下 M 機制」。 |
| **畫布工具列** | `canvas-toolbar` | 畫布區頂端 | 「↶ 復原」、圖層標題、「−」「適寬」「適頁」「＋」、格式選單、「匯出」。 |
| **作業定義** | `property-inspector` | 視窗右側 | 標題為「作業定義」。欄位為「功能名稱」「說明」「I 輸入」「O 輸出」「C 控制」「M 機制」「N 附註」，以及「套用修改」。 |
| **本圖檢核** | `status-bar` | 畫布區下方 | 標題為「本圖檢核」。顯示「✓ 未發現差異」或「N 項提醒」，並可提供「補入上層」「分配至 …」「只在本層顯現」。 |

狀態文字顯示在工具列，不在視窗最底端。現行畫面沒有獨立的底部狀態列。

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
    description: 顯示應用名稱、狀態文字與全域操作按鈕
    components:
      - 應用程式標題（IDEF0、功能解構工作臺）與狀態文字
      - 全域操作按鈕（新建、切換、儲存、匯入、製作《系統企劃書》、型態清單、編輯 YAML、使用說明）
      - 「匯入」選單（MV産生器範例、訂單範例、匯入 YAML）

  - id: left-sidebar
    name_zh: 模型階層／本圖功能
    name_en: Sidebar
    position: left
    description: 圖層階層與本圖功能清單
    components:
      - 模型階層（A-0　系統概觀，以及 A0、A1 等圖層）
      - 本圖功能
      - ＋ 新增功能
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
          - 圖層標題（A-0 · 系統黑箱，或其他圖層 · 功能分解）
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
    name_zh: 作業定義
    name_en: Activity Definition
    position: right
    description: 已選取功能的作業定義編輯區
    components:
      - 功能名稱
      - 說明
      - I 輸入
      - O 輸出
      - C 控制
      - M 機制
      - N 附註
      - 套用修改
      - 進入子圖／分解作業
      - 刪除作業

  - id: bottom-status-bar
    name_zh: 本圖檢核
    name_en: Diagram Audit
    position: bottom-of-canvas
    description: 畫布下方的本圖檢核。工具列另顯示狀態文字。
    components:
      - 本圖檢核結果（✓ 未發現差異／N 項提醒）
      - 補入上層、分配至、只在本層顯現
      - 工具列狀態文字（例如：本機已暫存、修改尚未套用、已放棄欄位修改）
```

## 細部元件規格清單

此清單將每個區域裡的按鈕、選單與畫面文字賦予標準識別碼（ID），溝通時可用於指定單一標的：

### 1. 工具列 (`top-toolbar`)

- **標題與狀態區 (`brand-status`)**
  - `app-title`: 應用程式名稱（「IDEF0」「功能解構工作臺」）
  - `status-text`: 狀態文字（例如「本機已暫存」「修改尚未套用」「已放棄欄位修改」「請另存專案」「已開啟 …」「已另存 …」「已下載 …」「已取得工作目錄，imgs 已就緒」）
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

### 2. 模型階層／本圖功能 (`left-sidebar`)

- **模型階層 (`hierarchy-tree`)**
  - `node-a-minus-0`: 頂層環境圖節點（`A-0　系統概觀`）
  - `node-a0`: 頂層分解圖節點（如 `A0　…`）
  - `node-child-list`: 子圖節點清單（`A1`、`A2`…）
  - `hierarchy-issue-count`: 「分解圖共 N 項提醒」
- **本圖功能 (`diagram-activity-list`)**
  - `activity-list`: 本圖功能清單
  - `btn-add-node`: ＋ 新增功能
  - `btn-interface-list`: 查看介面清單

### 3. 畫布區 (`main-canvas`)

- **畫布工具列 (`canvas-toolbar`)**
  - `btn-undo`: ↶ 復原
  - `canvas-title`: 圖層標題（`A-0 · 系統黑箱`，或其他圖層 `· 功能分解`）
  - `zoom-controls`: 「−」「適寬」「適頁」「＋」
  - `select-export-format`: 格式選單（`SVG`、`PNG`、`DOT`、`Graphviz`、`Markdown + SVG`、`Markdown + SVG（ZIP）`、`本層 YAML`）
  - `btn-export-canvas`: 匯出
- **圖表繪製區 (`diagram-viewport`)**
  - `idef0-box`: 功能方塊（顯示功能名稱與節點編號）
  - `icom-arrows`: 四向箭頭與標籤（`I` 左輸入、`O` 右輸出、`C` 上控制、`M` 下機制）
  - `quick-jump`: 快速定位（`I 輸入`、`O 輸出`、`C 控制`、`M 機制`、`N 附註`）
  - `canvas-legend`: 底部方向圖例列（`左 I 輸入`、`右 O 輸出`、`上 C 控制`、`下 M 機制`）

### 4. 作業定義 (`right-inspector`)

- **節點資訊區 (`node-meta`)**
  - `panel-title`: 作業定義
  - `input-node-name`: 功能名稱
  - `input-node-desc`: 說明
- **ICOM 與附註 (`icom-fields`)**
  - `panel-input`: **I 輸入**
  - `panel-output`: **O 輸出**
  - `panel-control`: **C 控制**
  - `panel-mechanism`: **M 機制**
  - `panel-note`: **N 附註**
  - `btn-apply`: 套用修改
  - `btn-enter-child`: 進入子圖／分解作業
  - `btn-delete-activity`: 刪除作業

未選取功能時，右欄顯示「請選取一個活動方塊。」未套用就切換時，提示「請先按右欄「套用修改」。若要放棄修改，請按 Esc。」

### 5. 本圖檢核 (`status-bar`)

- `audit-title`: 本圖檢核
- `audit-result`: 「✓ 未發現差異」或「N 項提醒」
- `btn-fix-parent`: 補入上層
- `btn-fix-assign`: 分配至 …
- `btn-local-only`: 只在本層顯現
- `status-message`: 工具列狀態文字，依執行結果顯示

## 協作辭彙

修改介面時，使用本檔已定義的繁中名稱或英文識別碼。只針對被提及之標的進行變更。畫面標籤照原文。
