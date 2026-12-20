import { parseImportedYaml } from "./yaml";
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

export function loadSampleModel(): Idef0Model {
  return parseImportedYaml([
    { name: "a-0.yaml", text: SAMPLE_A_MINUS_0_YAML },
    { name: "a0.yaml", text: SAMPLE_A0_YAML },
  ]);
}
