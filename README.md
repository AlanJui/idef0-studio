# IDEF0 Studio — 系統分析與功能解構

以 IDEF0 由上而下解構系統：先把系統看成 A-0 黑箱，再拆成 A0 子功能，並用左輸入、上控制、右輸出、下機制檢查因果關係與上下層邊界。

內建範例：閩音詩詞MV産生器（`examples/idef0/a-0.yaml`、`examples/idef0/a0.yaml`）。

## 功能

- 編輯 A-0 黑箱與各層子功能；欄位順序為 Input、Output、Control、Mechanism
- 圖上 ICOM 線條使用與欄名相同的顏色：輸入／輸出 `#9ec9d6`、控制 `#e0b86c`、機制 `#7dcea0`
- 即時繪製 IDEF0 圖，活動可再分解為下一層
- 自動檢查上下層 ICOM 邊界是否一致
- 匯入／匯出 YAML
- 匯出 SVG、PNG
- 匯出繁體中文系統企劃書（`系統企劃書.md`）
- 複製可貼進 Markdown 的 Graphviz DOT 與 Mermaid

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
