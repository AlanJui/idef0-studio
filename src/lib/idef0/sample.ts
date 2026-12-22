import { parseImportedYaml, parseProjectTree } from "./yaml";
import { projectToModel } from "./model";
import type { Idef0Model } from "./types";

export const SAMPLE_A_MINUS_0_YAML = `name: 閩音詩詞MV産生器
description: 依據Excel之【漢字注音】工作表，製作：帶有語音誦讀+漢字標音字幕之閩音詩詞 MV 影片。
inputs: [
  { name: 漢字注音工作表, type: Excel檔案 },
]
outputs: [
  { name: 閩音詩詞MV影片, type: .mp4檔案 }
]
controls: []
mechanisms: [
  { name: 操作介面, type: 網頁介面 },
  { name: 影片合成器, type: 影片合成器 },
  # App: 閩音 (https://minnan-voice.apps.grok.bot/)
  { name: 語音合成器, type: TTS語音合成器 },
  # App: 標音字幕圖 (https://piau-cards.apps.grok.bot/)
  { name: 字幕合成器, type: 字幕合成器 }
]
`;

export const SAMPLE_A0_YAML = `diagram: 閩音詩詞MV産生器
process:
  - id: 1
    name: 製作漢字標音網頁
    description: 依據Excel之【漢字注音】工作表，製作漢字標音網頁。
    inputs: [
      { name: 漢字注音工作表, type: Excel檔案 },
    ]
    outputs: [
      { name: 漢字標音網頁, type: HTML檔案 }
    ]
    controls: []
    mechanisms: []
  - id: 2
    name: 製作閩南話誦讀語音
    description: 依據【漢字標音網頁】檔案工，産出閩南話誦讀語音檔案。
    inputs: [
      { name: 漢字標音網頁, type: HTML檔案 },
    ]
    outputs: [
      { name: 閩音誦讀語音, type: .wav檔案 },
      { name: 閩音誦讀字幕, type: .srt檔案 },
      { name: 字幕合成清單, type: .csv檔案 }
    ]
    controls: []
    mechanisms: []
  - id: 3
    name: 製作圖形化漢字標音字幕
    description: 依據【漢字標音網頁】檔案工，産出閩音詩詞MV檔案。
    inputs: [
      { name: 漢字標音網頁, type: HTML檔案 },
      { name: 閩音誦讀字幕, type: .srt檔案 },
      { name: 字幕合成清單, type: .csv檔案 }
    ]
    outputs: [
      { name: 閩音詩詞MV, type: .mp4檔案 }
    ]
    controls: []
    mechanisms: []
  - id: 4
    name: 製作閩音詩詞MV影片
    description: 依據【閩音誦讀語音】與【閩音詩詞MV】檔案工，産出閩音詩詞MV影片。
    inputs: [
      { name: 閩音誦讀語音, type: .wav檔案 },
      { name: 閩音詩詞MV, type: .mp4檔案 }
    ]
    outputs: [
      { name: 閩音詩詞MV影片, type: .mp4檔案 }
    ]
    controls: []
    mechanisms: [
      { name: 操作介面, type: 網頁介面 }
    ]
`;

export const SAMPLE_ORDER_YAML = `name: 客戶訂單履行系統
description: 分析客戶訂單履行功能與跨層 ICOM 追蹤。
inputs:
  - name: 客戶訂單
    type: ""
outputs:
  - name: 已交付訂單
    type: ""
  - name: 履行紀錄
    type: ""
controls:
  - name: 訂單處理政策（含庫存與出貨規則）
    type: ""
  - name: 服務水準規範（含交期規則）
    type: ""
mechanisms:
  - name: 訂單管理／ERP 系統
    type: ""
  - name: 作業人員與物流設備
    type: ""
process:
  - name: 接收並確認訂單
    description: 接收客戶訂單並確認內容。
    inputs:
      - name: 客戶訂單
        type: ""
    outputs:
      - name: 已確認訂單
        type: ""
    controls:
      - name: 訂單處理政策（含庫存與出貨規則）
        type: ""
    mechanisms:
      - name: 訂單管理／ERP 系統
        type: ""
    process: []
  - name: 處理訂單與規劃出貨
    description: 檢查庫存、安排出貨並產出出貨計畫。
    inputs:
      - name: 已確認訂單
        type: ""
    outputs:
      - name: 出貨計畫
        type: ""
    controls:
      - name: 訂單處理政策（含庫存與出貨規則）
        type: ""
      - name: 服務水準規範（含交期規則）
        type: ""
    mechanisms:
      - name: 訂單管理／ERP 系統
        type: ""
      - name: 作業人員與物流設備
        type: ""
    process:
      - name: 檢查庫存
        description: 解析訂單明細、查詢庫存並判定可供應性。
        inputs:
          - name: 已確認訂單
            type: ""
        outputs:
          - name: 庫存確認結果
            type: ""
        controls:
          - name: 訂單處理政策（含庫存與出貨規則）
            type: ""
        mechanisms:
          - name: 訂單管理／ERP 系統
            type: ""
        process:
          - name: 解析訂單明細
            description: 解析已確認訂單的明細。
            note: 來源模型未列控制。範例補上控制「訂單處理政策（含庫存與出貨規則）」。
            inputs:
              - name: 已確認訂單
                type: ""
            outputs:
              - name: 解析後訂單明細
                type: ""
            controls:
              - name: 訂單處理政策（含庫存與出貨規則）
                type: ""
            mechanisms: []
            process: []
          - name: 查詢可用庫存
            description: 依解析後明細查詢可用庫存。
            note: 來源模型未列控制。範例補上控制「訂單處理政策（含庫存與出貨規則）」。
            inputs:
              - name: 解析後訂單明細
                type: ""
            outputs:
              - name: 可用庫存查詢結果
                type: ""
            controls:
              - name: 訂單處理政策（含庫存與出貨規則）
                type: ""
            mechanisms:
              - name: 訂單管理／ERP 系統
                type: ""
            process: []
          - name: 判定庫存可供應性
            description: 依庫存查詢結果判定是否可供應。
            inputs:
              - name: 可用庫存查詢結果
                type: ""
            outputs:
              - name: 庫存確認結果
                type: ""
            controls:
              - name: 訂單處理政策（含庫存與出貨規則）
                type: ""
            mechanisms: []
            process: []
      - name: 安排出貨
        description: 依庫存確認結果與已確認訂單安排出貨。
        inputs:
          - name: 庫存確認結果
            type: ""
          - name: 已確認訂單
            type: ""
        outputs:
          - name: 出貨安排
            type: ""
        controls:
          - name: 訂單處理政策（含庫存與出貨規則）
            type: ""
        mechanisms:
          - name: 訂單管理／ERP 系統
            type: ""
        process: []
      - name: 確認交期並產出出貨計畫
        description: 確認交期並產出出貨計畫。
        inputs:
          - name: 出貨安排
            type: ""
        outputs:
          - name: 出貨計畫
            type: ""
        controls:
          - name: 服務水準規範（含交期規則）
            type: ""
        mechanisms:
          - name: 作業人員與物流設備
            type: ""
        process: []
  - name: 完成交付
    description: 依出貨計畫完成交付並留下履行紀錄。
    inputs:
      - name: 出貨計畫
        type: ""
    outputs:
      - name: 已交付訂單
        type: ""
      - name: 履行紀錄
        type: ""
    controls:
      - name: 服務水準規範（含交期規則）
        type: ""
    mechanisms:
      - name: 作業人員與物流設備
        type: ""
    process: []
`;

export function loadSampleModel(): Idef0Model {
  return parseImportedYaml([
    { name: "a-0.yaml", text: SAMPLE_A_MINUS_0_YAML },
    { name: "a0.yaml", text: SAMPLE_A0_YAML },
  ]);
}

export function loadOrderSampleModel(): Idef0Model {
  return projectToModel(parseProjectTree(SAMPLE_ORDER_YAML));
}
