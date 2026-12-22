# IDEF0 Studio — 功能解構工作臺

以 IDEF0 由上而下解構系統：先把系統看成 A-0 黑箱，再拆成 A0 子功能，並用左輸入、上控制、右輸出、下機制檢查因果關係與上下層邊界。

內建範例：閩音詩詞MV産生器（「匯入」→「詩詞産生器範例」；`examples/idef0/a-0.yaml`、`examples/idef0/a0.yaml`），以及客戶訂單履行系統（「匯入」→「訂單範例」）。工作臺圖面的邊界 ICOM 寫成 `I1 名稱`、`C1 名稱`、`O1 名稱`、`M1 名稱`。內部流只寫名稱。下層連到上層 ICOM 的流程只存編號，名稱以上層為準。功能定義的 I、C、O、M 欄可從選單插入本圖與上層的編號流程，插入後仍可改文字。

## 功能

- 三欄工作臺：模型階層、圖面、功能定義
- 新建、儲存、匯入（詩詞産生器範例、訂單範例、匯入 YAML／JSON）、匯出、編輯 YAML
- 復原、縮放、本圖檢核與補入上層／分配
- 圖面滾輪：一般滾輪上下捲動，Shift 加滾輪左右捲動，Ctrl 加滾輪縮放；拖曳平移不變
- 附註、快速定位 I／O／C／M／N
- 匯出對話框可選文件範本與存檔目錄路徑，並匯出 SVG、PNG、DOT、Graphviz、Markdown + SVG、ZIP、本層 YAML
- 匯出繁體中文系統企劃書（「匯出」對話框內「匯出企統企劃書」；預設範本一，檔名 `系統企劃書.md`，含 Graphviz 附錄）
- 文件範本可選範本二：下載 `系統企劃書.zip`，內含表格、檢核清單與 `imgs` 圖檔
- 製作《系統企劃書》：選擇範本後預覽、ZIP、寫入工作目錄

## 本機執行

```bash
npm install
npm run dev -- -p 3850
```

瀏覽器開啟 `http://127.0.0.1:3850`。

## YAML 格式

A-0 黑箱：

```yaml
name: 系統名稱
description: 系統說明
inputs: [
  { name: 輸入名稱, type: 型別 },
]
outputs: [
  { name: 輸出名稱, type: 型別 }
]
controls: []
mechanisms: [
  { name: 機制名稱, type: 型別 }
]
```

A0 分解：

```yaml
diagram: 系統名稱
process:
  - id: 1
    name: 子功能名稱
    description: 說明
    inputs: [
      { name: 輸入名稱, type: 型別 },
    ]
    outputs: [
      { name: 輸出名稱, type: 型別 }
    ]
    controls: []
    mechanisms: []
```
