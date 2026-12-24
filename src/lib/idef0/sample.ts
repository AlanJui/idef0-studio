import { parseProjectTree } from "./yaml";
import { projectToModel } from "./model";
import type { Idef0Model } from "./types";

export const SAMPLE_MV_YAML = `name: 閩音詩詞MV産生器
description: 依據Excel之【漢字注音】工作表，製作：帶有語音誦讀+漢字標音字幕之閩音詩詞 MV 影片。
note: "- 語音合成器：閩音 App（https://minnan-voice.apps.grok.bot/）使用 TTS API 將漢字成合語音"
inputs:
  - name: 詩詞漢字文檔
    type: "11"
outputs:
  - name: 閩音詩詞MV影片
    type: "2"
controls:
  - name: 漢字標音轉換指引
    type: "3"
mechanisms:
  - name: 漢字標音工具
    type: "5"
  - name: 影片合成器
    type: "5"
  - name: 語音合成器
    type: "5"
  - name: 字幕合成器
    type: "5"
types:
  - id: 1
    name: .xls檔案
  - id: 2
    name: .mp4檔案
  - id: 3
    name: 作業指導書
  - id: 4
    name: 操作介面
  - id: 5
    name: App
  - id: 6
    name: .html 檔案
  - id: 7
    name: .wav檔案
  - id: 8
    name: .srt檔案
  - id: 9
    name: .csv檔案
  - id: 10
    name: .png檔案
  - id: 11
    name: .txt檔案
  - id: 12
    name: Grok Bot
process:
  - id: A1
    name: 製作漢字標音網頁
    description: 依據Excel之【漢字注音】工作表，製作漢字標音網頁。
    note: |-
      Piau-Im 專案：
      - a100.py
      - a200.py
      - a300.py
      - a400.py
      - c200.py
      - b000.py
    inputs:
      - I1
    outputs:
      - name: 漢字標音網頁
        type: "6"
    controls:
      - C1
    mechanisms:
      - M1
    process:
      - id: A11
        name: 標注漢字讀音
        description: ""
        note: ""
        inputs:
          - I1
        outputs:
          - name: 【漢字注音】工作表
            type: "1"
        controls:
          - C1
        mechanisms:
          - name: a100.py
            type: "5"
            branch: M1
        process: []
      - id: A12
        name: 校訂漢字讀音
        description: ""
        note: ""
        inputs:
          - A11.O1
        outputs:
          - name: 已校對【漢字注音】工作表
            type: "1"
        controls:
          - C1
        mechanisms:
          - name: a300.py
            type: "5"
            branch: M1
        process: []
      - id: A13
        name: 製作標音網頁
        description: ""
        note: ""
        inputs:
          - A12.O1
        outputs:
          - O1
        controls:
          - C1
        mechanisms:
          - name: a400.py
            type: "5"
            branch: M1
          - name: c200.py
            type: "5"
            branch: M1
        process: []
  - id: A2
    name: 製作閩南話誦讀語音
    description: 依據【漢字標音網頁】檔案，產出閩南話誦讀語音檔案。
    note: ""
    inputs:
      - A1.O1
    outputs:
      - name: 閩音誦讀語音
        type: "7"
      - name: 閩音誦讀字幕
        type: "8"
      - name: 字幕合成清單
        type: "9"
    controls:
      - C1
    mechanisms:
      - M3
      - M4
    process:
      - id: A21
        name: 製作合成清單
        description: ""
        note: "App: 閩音（https://minnan-voice.apps.grok.bot/）"
        inputs:
          - I1
        outputs:
          - name: 漢字音節【合成清單】
            type: ""
        controls:
          - C1
        mechanisms:
          - M1
        process: []
      - id: A22
        name: 製作閩語誦讀語音
        description: ""
        note: "App: 閩音（https://minnan-voice.apps.grok.bot/）"
        inputs:
          - A21.O1
        outputs:
          - O1
          - O3
        controls: []
        mechanisms:
          - M1
        process: []
      - id: A23
        name: 製作漢字標音字幕
        description: ""
        note: ""
        inputs:
          - A21.O1
        outputs:
          - O2
        controls:
          - C1
        mechanisms:
          - M2
        process: []
  - id: A3
    name: 製作圖形化漢字標音字幕
    description: 依據【漢字標音網頁】檔案，產出閩音詩詞MV檔案。
    note: 目前【字幕合成清單 | .csv檔案】用途定位，尚未明確。
    inputs:
      - A2.O3
      - A2.O2
      - A1.O1
    outputs:
      - name: 圖形化漢字標音字幕
        type: "10"
    controls:
      - C1
    mechanisms:
      - name: 漢字標音字幕輔助工具
        type: "12"
        local: true
    process: []
  - id: A4
    name: 製作閩音詩詞MV影片
    description: 依據【閩音誦讀語音】與【閩音詩詞MV】檔案，產出閩音詩詞MV影片。
    note: ""
    inputs:
      - A3.O1
      - A2.O1
    outputs:
      - O1
    controls: []
    mechanisms:
      - M2
    process: []
`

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
  return projectToModel(parseProjectTree(SAMPLE_MV_YAML));
}

export function loadOrderSampleModel(): Idef0Model {
  return projectToModel(parseProjectTree(SAMPLE_ORDER_YAML));
}
