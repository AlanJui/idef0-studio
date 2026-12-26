import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import {
  loadOrderSampleModel,
  loadSampleModel,
  SAMPLE_MV_YAML,
} from "./sample";
import { parseImportedYaml } from "./yaml";
import { verifyCurrent, verifyModel } from "./verify";
import { renderDiagramSvg } from "./render-svg";
import { renderDiagramDot } from "./render-dot";
import { renderPlanningDot } from "./render-planning-dot";
import { layerGraphviz, layerInterfaceView } from "./layer-export";
import { interfaceListHtml } from "./interface-window";
import { renderDiagramMermaid } from "./render-mermaid";
import { layoutDiagram, type LayoutBox, type Point } from "./layout";
import { createBlankModel, decomposeActivity, modelToProject, projectToModel } from "./model";
import { dumpProjectYaml, parseProjectTree } from "./yaml";
import { SWITCH_FILE_PATTERN, SWITCH_OPEN_FILTERS, switchOpenOptions } from "./folder";
import {
  directoryContainingFile,
  embedCompanionImages,
  ensureImgsDirectory,
  exportSuggestedName,
  exportUsesImgsFolder,
  IMGS_FOLDER_NAME,
  imgsDirectoryExists,
  payloadForSavedName,
  savePickerOptions,
  WORK_PICKER_ID,
  workPickerStart,
} from "./save-as";
import { analyzeCurrent, markLocalOnly } from "./analyze";
import {
  PLANNING_DOCUMENT_FILENAME,
  renderPlanningDocument,
} from "./render-planning-md";
import {
  PLANNING_TEMPLATE2_FILENAME,
  planningTemplate2Files,
  renderPlanningTemplate2,
} from "./render-planning-md-v2";
import { interpretViewportWheel } from "./viewport-wheel";
import {
  icomPickerOptions,
  insertIcomFlow,
  parseIcomField,
} from "./icom-picker";
import {
  canonicalizeModel,
  remapChildIcomCodes,
  remapSameLayerOutputCodes,
  resolveItem,
} from "./icom-ref";
import { findActivity, insertProcess, moveProcess, removeProcess, updateActivity } from "./model";
import { deleteFlowType, typeName } from "./type-list";

function segmentCrossesBox(start: Point, end: Point, box: LayoutBox): boolean {
  const left = Math.min(start.x, end.x);
  const right = Math.max(start.x, end.x);
  const top = Math.min(start.y, end.y);
  const bottom = Math.max(start.y, end.y);
  if (start.y === end.y) {
    return (
      start.y > box.y &&
      start.y < box.y + box.h &&
      left < box.x + box.w &&
      right > box.x
    );
  }
  if (start.x === end.x) {
    return (
      start.x > box.x &&
      start.x < box.x + box.w &&
      top < box.y + box.h &&
      bottom > box.y
    );
  }
  return true;
}

test("可解析使用者提供的 MV 産生器 YAML", () => {
  const model = projectToModel(parseProjectTree(SAMPLE_MV_YAML));
  assert.equal(model.systemName, "閩音詩詞MV産生器");
  assert.equal(model.diagrams["A-0"].activities[0]?.inputs[0]?.name, "詩詞漢字文檔");
  assert.equal(model.diagrams.A0.activities.length, 4);
  assert.equal(model.diagrams.A0.activities[3]?.mechanisms[0]?.code, "M2");
  assert.equal(
    resolveItem(model, "A0", "mechanism", model.diagrams.A0.activities[3]!.mechanisms[0]!).name,
    "影片合成器",
  );
  assert.equal(model.diagrams.A1.activities.length, 3);
  assert.equal(model.diagrams.A1.activities[2]?.outputs[0]?.code, "O1");
  assert.equal(model.diagrams.A2.activities.length, 3);
  assert.equal(model.diagrams.A2.activities[0]?.inputs[0]?.code, "I1");
  assert.equal(
    resolveItem(model, "A2", "input", model.diagrams.A2.activities[0]!.inputs[0]!).name,
    "漢字標音網頁",
  );
  assert.equal(model.diagrams.A2.activities[0]?.mechanisms[0]?.code, "M1");
  assert.equal(
    resolveItem(model, "A2", "mechanism", model.diagrams.A2.activities[0]!.mechanisms[0]!).name,
    "語音合成器",
  );
  assert.equal(model.diagrams.A0.activities[1]?.outputs[0]?.name, "閩音誦讀語音");
  assert.equal(model.diagrams.A0.activities[1]?.outputs[0]?.code, undefined);
  assert.deepEqual(
    model.diagrams.A0.activities.map((activity) => activity.id),
    ["A1", "A2", "A3", "A4"],
  );
  assert.deepEqual(
    model.diagrams.A2.activities.map((activity) => activity.id),
    ["A21", "A22", "A23"],
  );
});

test("MV 範例 A3 沒有機制", () => {
  const model = loadSampleModel();
  assert.equal(model.types?.some((entry) => entry.name === "Grok Bot"), false);
  assert.equal(model.diagrams.A0.activities[2]?.id, "A3");
  assert.deepEqual(model.diagrams.A0.activities[2]?.mechanisms, []);
  assert.doesNotMatch(renderDiagramSvg(model, "A0"), /漢字標音字幕輔助工具/);
  assert.doesNotMatch(renderDiagramSvg(model, "A-0"), /漢字標音字幕輔助工具/);
  const dumped = dumpProjectYaml(model);
  assert.doesNotMatch(dumped, /Grok Bot/);
  assert.doesNotMatch(dumped, /漢字標音字幕輔助工具/);
  assert.doesNotMatch(dumped, /local: true/);
});

test("介面清單 HTML 含本層表格與關閉", () => {
  const html = interfaceListHtml(layerInterfaceView(loadSampleModel(), "A1"));
  assert.match(html, /本層介面清單/);
  assert.match(html, /關閉/);
  assert.match(html, /a300\.py/);
  assert.match(html, /漢字標音工具/);
  assert.match(html, /作業與 ICOM/);
});

test("MV 範例 A1 機制依 YAML 畫出", () => {
  const model = loadSampleModel();
  assert.equal(model.diagrams.A1.activities[0]?.mechanisms[0]?.code, "M1");
  assert.equal(model.diagrams.A1.activities[1]?.mechanisms[0]?.name, "a300.py");
  assert.equal(model.diagrams.A1.activities[1]?.mechanisms[0]?.branch, undefined);
  assert.equal(model.diagrams.A1.activities[2]?.mechanisms[0]?.name, "a400.py");
  assert.equal(model.diagrams.A1.activities[2]?.mechanisms[1]?.name, "c200.py");
  const svg = renderDiagramSvg(model, "A1");
  assert.match(svg, /M1 漢字標音工具 \(App\)/);
  assert.match(svg, /M\? a300\.py \(App\)/);
  assert.match(svg, /M\? a400\.py \(App\)/);
  assert.match(svg, /M\? c200\.py \(App\)/);
  assert.doesNotMatch(svg, /M1\.[1-4] /);
  assert.doesNotMatch(svg, /a100\.py/);
});

test("專案 YAML 匯出會寫入 process id", () => {
  const dumped = dumpProjectYaml(loadSampleModel());
  for (const id of ["A1", "A2", "A3", "A4", "A11", "A12", "A13", "A21", "A22", "A23"]) {
    assert.match(dumped, new RegExp(`(?:^|\\n)\\s*- id: ${id}\\s*(?:\\n|$)`));
  }
  const roundtrip = projectToModel(parseProjectTree(dumped));
  assert.deepEqual(
    roundtrip.diagrams.A0.activities.map((activity) => activity.id),
    ["A1", "A2", "A3", "A4"],
  );
  assert.deepEqual(
    roundtrip.diagrams.A2.activities.map((activity) => activity.id),
    ["A21", "A22", "A23"],
  );
});

test("沒有 id 的舊專案 YAML 仍依圖面順序編號", () => {
  const model = projectToModel(
    parseProjectTree(`name: 舊專案
process:
  - name: 第一個
    process:
      - name: 下一層
  - name: 第二個
`),
  );
  assert.deepEqual(
    model.diagrams.A0.activities.map((activity) => activity.id),
    ["A1", "A2"],
  );
  assert.equal(model.diagrams.A1.activities[0]?.id, "A11");
});

test("process id 與圖面位置不符時會報錯", () => {
  assert.throws(
    () =>
      projectToModel(
        parseProjectTree(`name: 錯號
process:
  - id: A2
    name: 第一個
`),
      ),
    /process 的 id 應為 A1，實際為 A2/,
  );
});

test("專案 YAML 讀寫型態清單與型態編號", () => {
  const model = loadSampleModel();
  const html = model.types?.find((entry) => entry.name === ".html 檔案");
  assert.ok(html);
  assert.equal(model.diagrams.A0.activities[0]?.outputs[0]?.type, html?.id);
  assert.equal(
    typeName(model, resolveItem(model, "A0", "output", model.diagrams.A0.activities[0]!.outputs[0]!).type),
    ".html 檔案",
  );
  assert.match(renderDiagramSvg(model, "A0"), /\.html 檔案/);
  assert.doesNotMatch(renderDiagramSvg(model, "A0"), /HTML檔案/);
  const dumped = dumpProjectYaml(model);
  assert.match(dumped, /(?:^|\n)types:\n/);
  assert.match(dumped, /name: \.html 檔案/);
  assert.match(dumped, /type: "?6"?/);
  const roundtrip = projectToModel(parseProjectTree(dumped));
  assert.equal(
    typeName(roundtrip, roundtrip.diagrams.A0.activities[0]?.outputs[0]?.type ?? ""),
    ".html 檔案",
  );
});

test("仍被流程使用的型態不能刪除", () => {
  const model = loadSampleModel();
  const html = model.types?.find((entry) => entry.name === ".html 檔案");
  assert.ok(html);
  assert.throws(() => deleteFlowType(model, html!.id), /此型態仍被流程使用/);
});

test("作業前移會重編同層編號並保留連線", () => {
  const model = loadSampleModel();
  const moved = moveProcess(model, "A2", "A22", -1);
  assert.deepEqual(
    moved.diagrams.A2.activities.map((activity) => activity.id),
    ["A21", "A22", "A23"],
  );
  assert.equal(moved.diagrams.A2.activities[0]?.name, "製作閩語誦讀語音");
  assert.equal(moved.diagrams.A2.activities[1]?.name, "製作合成清單");
  assert.equal(moved.diagrams.A2.activities[1]?.outputs[0]?.name, "漢字音節【合成清單】");
  assert.equal(moved.diagrams.A2.activities[2]?.inputs[0]?.code, "A22.O1");
});

test("範例模型的輸入輸出邊界一致", () => {
  const model = loadSampleModel();
  const issues = verifyCurrent(model, "A0");
  assert.equal(
    issues.some((issue) => issue.code === "Input（輸入）-missing-parent"),
    false
  );
  assert.equal(
    issues.some((issue) => issue.severity === "error" && issue.code.includes("Output")),
    false
  );
  assert.equal(
    issues.some((issue) => issue.code === "boundary-ok"),
    true
  );
});

test("A0 圖會排出四個活動方塊，並畫出內部資料流", () => {
  const model = loadSampleModel();
  const layout = layoutDiagram(model, "A0");
  assert.equal(layout.boxes.length, 4);
  assert.ok(layout.boxes[0].x < layout.boxes[1].x);
  assert.ok(layout.boxes[0].y < layout.boxes[1].y);
  assert.ok(layout.arrows.length > 4);
  const svg = renderDiagramSvg(model, "A0");
  assert.match(svg, /製作漢字標音網頁/);
  assert.match(svg, /閩音詩詞MV影片/);
  assert.match(svg, /漢字標音網頁/);
  assert.match(svg, />A1</);
  assert.doesNotMatch(svg, /1  A1/);
  assert.match(svg, /詩詞漢字文檔/);
  assert.doesNotMatch(svg, />A-0</);
  assert.match(svg, / A 7 7 /);
  const inputArrow = layout.arrows.find((arrow) => arrow.id === "ext-in-詩詞漢字文檔-A1");
  assert.ok(inputArrow);
  assert.equal(inputArrow.points[0]?.y, inputArrow.points.at(-1)?.y);
  assert.equal(inputArrow.points.at(-1)?.x, layout.boxes[0]?.x);
  for (const arrow of layout.arrows) {
    for (let index = 1; index < arrow.points.length; index += 1) {
      const start = arrow.points[index - 1];
      const end = arrow.points[index];
      for (const box of layout.boxes) {
        assert.equal(
          segmentCrossesBox(start, end, box),
          false,
          `${arrow.id} 穿過 ${box.id}`
        );
      }
    }
  }
  assert.match(svg, /stroke="#9ec9d6"/);
  assert.match(svg, /stroke="#7dcea0"/);
  assert.match(svg, /fill="#9ec9d6"/);
  assert.match(svg, /fill="#e0b86c"/);
  assert.match(svg, /fill="#7dcea0"/);
});

test("A-0 圖維持左輸入、右輸出、下機制", () => {
  const model = loadSampleModel();
  const svg = renderDiagramSvg(model, "A-0");
  assert.match(svg, /詩詞漢字文檔/);
  assert.match(svg, /語音合成器/);
  assert.match(svg, /A-0/);
  const layout = layoutDiagram(model, "A-0");
  const mechLabels = layout.labels.filter((label) => label.kind === "mechanism");
  const positions = new Set(mechLabels.map((label) => `${label.x}:${label.y}`));
  assert.equal(positions.size, mechLabels.length);
});

test("可輸出 Graphviz 四向埠與 Mermaid 語法", () => {
  const model = loadSampleModel();
  const dot = renderDiagramDot(model, "A0");
  assert.match(dot, /A1:e -> A2:w/);
  assert.match(dot, /EXT_MECH_0 -> A1:s/);
  assert.match(dot, /EXT_MECH_3 -> A4:s/);
  assert.doesNotMatch(dot, /EXT_MECH_\d+ -> A3:s/);
  assert.match(dot, /color="#9ec9d6"/);
  assert.match(dot, /color="#7dcea0"/);
  const mermaid = renderDiagramMermaid(model, "A-0");
  assert.match(mermaid, /flowchart TB/);
  assert.match(mermaid, /direction LR/);
  assert.match(mermaid, /詩詞漢字文檔/);
  assert.match(mermaid, /subgraph row\[" "\]/);
  assert.match(mermaid, /subgraph core\[" "\]/);
  assert.match(mermaid, /M0 -\.-> row/);
  assert.match(mermaid, /row ~~~ M0/);
  assert.doesNotMatch(mermaid, /M0 -\.-> core/);
  const contextCore = mermaid.slice(
    mermaid.indexOf('subgraph core[" "]'),
    mermaid.indexOf("    end")
  );
  assert.match(contextCore, /A0\[/);
  assert.doesNotMatch(contextCore, /I0\[/);
  assert.doesNotMatch(contextCore, /O0\[/);
  assert.match(mermaid, /stroke:#9ec9d6/);
  assert.match(mermaid, /stroke:#7dcea0/);
  const downward = renderDiagramMermaid(model, "A0");
  assert.match(downward, /flowchart TB/);
  assert.match(downward, /direction TB/);
  assert.match(downward, /A1 ~~~ A2/);
  assert.match(downward, /I0 --> A1/);
  assert.match(downward, /A4 --> O0/);
  assert.match(downward, /M0 -\.-> A1/);
  assert.match(downward, /M1 -\.-> A2/);
  assert.match(downward, /subgraph rowM0\[" "\]/);
  assert.doesNotMatch(downward, /M0 -\.-> core/);
  assert.doesNotMatch(downward, /subgraph rowA4/);
  assert.match(downward, /stroke:#9ec9d6/);
  assert.match(downward, /stroke:#7dcea0/);
  const sideways = renderDiagramMermaid(model, "A0", "LR");
  assert.match(sideways, /flowchart TB/);
  assert.match(sideways, /direction LR/);
  assert.match(sideways, /M0 -\.-> A1/);
  assert.match(sideways, /M1 -\.-> A2/);
});

test("A-0 由左至右且機制在下，A0 由上至下且機制在左", () => {
  const model = loadSampleModel();
  model.diagrams["A-0"].activities[0]?.controls.push({
    name: "製作規範",
    type: "文件",
  });
  model.diagrams.A0.activities[0]?.controls.push({
    name: "製作規範",
    type: "文件",
  });
  const context = renderDiagramMermaid(model, "A-0");
  assert.match(context, /flowchart TB/);
  assert.match(context, /direction LR/);
  assert.match(context, /C0\["C 漢字標音轉換指引（作業指導書）"\]/);
  assert.match(context, /C1\["C 製作規範（文件）"\]/);
  assert.match(context, /C0 -\.-> row/);
  assert.match(context, /row ~~~ M0/);
  assert.match(context, /M0 -\.-> row/);
  const child = renderDiagramMermaid(model, "A0");
  assert.match(child, /flowchart TB/);
  assert.match(child, /direction TB/);
  assert.match(child, /C0\["C 漢字標音轉換指引（作業指導書）"\]/);
  assert.match(child, /C1\["C 製作規範（文件）"\]/);
  assert.match(child, /C1 -\.-> A1/);
  assert.match(child, /M0 -\.-> A1/);
  assert.match(child, /M1 -\.-> A2/);
  assert.doesNotMatch(child, /M0 -\.-> core/);
  assert.doesNotMatch(child, /C0 -\.-> core/);
  assert.doesNotMatch(child, /subgraph rowA4/);
});

test("A0 圖把各活動的機制、控制、輸入與輸出畫到該活動", () => {
  const model = loadSampleModel();
  model.diagrams.A0.activities[0]?.controls.push({
    name: "製作規範",
    type: "文件",
  });
  const mermaid = renderDiagramMermaid(model, "A0");
  assert.match(mermaid, /I0 --> A1/);
  assert.match(mermaid, /A1 -->\|"漢字標音網頁（\.html 檔案）"\| A2/);
  assert.match(mermaid, /A4 --> O0/);
  assert.match(mermaid, /C1 -\.-> A1/);
  assert.match(mermaid, /M0 -\.-> A1/);
  assert.match(mermaid, /M1 -\.-> A2/);
  assert.doesNotMatch(mermaid, /-\.-> core/);
});

test("YAML 匯出後可再匯入", () => {
  const model = loadSampleModel();
  const roundtrip = projectToModel(parseProjectTree(dumpProjectYaml(model)));
  assert.equal(roundtrip.diagrams.A0.activities[1]?.outputs.length, 3);
  assert.equal(roundtrip.diagrams.A2.activities.length, 3);
  assert.equal(verifyModel(roundtrip).length > 0, true);
});

test("可把 A1 再分解成下一層", () => {
  const model = decomposeActivity(loadSampleModel(), "A1", 3);
  assert.equal(model.diagrams.A1.activities.length, 3);
  assert.equal(model.diagrams.A1.activities[0]?.id, "A11");
});

test("本層 Graphviz 匯出沿用企劃書繪圖", () => {
  const model = loadSampleModel();
  assert.equal(layerGraphviz(model, "A-0"), renderPlanningDot(model, "A-0"));
  assert.equal(layerGraphviz(model, "A0"), renderPlanningDot(model, "A0"));
  assert.match(layerGraphviz(model, "A-0"), /I: 詩詞漢字文檔/);
  assert.match(layerGraphviz(model, "A0"), /M0:e -> A1:w/);
  assert.match(layerGraphviz(model, "A0"), /M1:e -> A2:w/);
});

test("企劃書 Graphviz 只把活動畫進方框，並用冒號標示 ICOM", () => {
  const model = loadSampleModel();
  const context = renderPlanningDot(model, "A-0");
  assert.match(context, /I: 詩詞漢字文檔/);
  assert.match(context, /O: 閩音詩詞MV影片/);
  assert.match(context, /M: 漢字標音工具/);
  assert.match(context, /shape=plaintext/);
  assert.match(context, /閩音詩詞MV産生器/);
  assert.match(context, />A0　</);
  assert.doesNotMatch(context, /A0 閩音詩詞MV産生器/);
  assert.match(context, /I0:e -> A0:w/);
  assert.match(context, /A0:e -> O0:w/);
  assert.match(context, /A0:p0:s -> M0:n/);

  const child = renderPlanningDot(model, "A0");
  assert.match(child, /rankdir=TB/);
  assert.match(child, /I: 詩詞漢字文檔/);
  assert.match(child, /M: 漢字標音工具/);
  assert.match(child, /製作閩音詩詞MV影片/);
  assert.match(child, />A4　</);
  assert.match(child, /M0:e -> A1:w/);
  assert.match(child, /M1:e -> A2:w/);
  assert.doesNotMatch(child, /A4 製作閩音詩詞MV影片/);

  model.diagrams["A-0"].activities[0]?.controls.push({
    name: "製作規範",
    type: "文件",
  });
  model.diagrams.A0.activities[0]?.controls.push({
    name: "製作規範",
    type: "文件",
  });
  const controlledContext = renderPlanningDot(model, "A-0");
  assert.match(controlledContext, /C: 製作規範/);
  assert.match(controlledContext, /C0:s -> A0:c0:n/);
  const controlledChild = renderPlanningDot(model, "A0");
  assert.match(controlledChild, /C: 製作規範/);
  assert.match(controlledChild, /C: 漢字標音轉換指引/);
  assert.match(controlledChild, /C1:w -> A1:e/);
});

test("系統企劃書檔名固定為 系統企劃書.md", () => {
  assert.equal(PLANNING_DOCUMENT_FILENAME, "系統企劃書.md");
});

test("範例模型可產生繁中系統企劃書，且只使用模型既有內容", () => {
  const markdown = renderPlanningDocument(loadSampleModel());
  assert.match(markdown, /^# 閩音詩詞MV産生器 系統企劃書/m);
  assert.match(markdown, /## 1\. 目的/);
  assert.match(markdown, /依據Excel之【漢字注音】工作表/);
  assert.match(markdown, /## 2\. 系統邊界/);
  assert.match(markdown, /詩詞漢字文檔（.txt檔案）/);
  assert.match(markdown, /閩音詩詞MV影片（\.mp4檔案）/);
  assert.match(markdown, /## 3\. 作業分解/);
  assert.match(markdown, /A1 製作漢字標音網頁/);
  assert.match(markdown, /A2 製作閩南話誦讀語音/);
  assert.match(markdown, /A1 → A2：漢字標音網頁（\.html 檔案）/);
  assert.match(markdown, /## 4\. ICOM 摘要/);
  assert.match(markdown, /語音合成器（App）/);
  assert.match(markdown, /漢字標音轉換指引（作業指導書）/);
  assert.match(markdown, /## 5\. 上下層邊界說明/);
  assert.match(markdown, /依下層活動推得的邊界/);
  assert.match(markdown, /## 6\. 待釐清的邊界問題/);
  assert.match(markdown, /a300\.py/);
  assert.match(markdown, /## 7\. 模型完整度/);
  assert.match(markdown, /## 附錄/);
  assert.match(markdown, /以下 IDEF0 塑模圖，由 Graphviz 繪製而成。/);
  assert.match(markdown, /### A-0：系統頂層概觀/);
  assert.match(markdown, /### A0：系統第 1 階層功能架構/);
  assert.match(markdown, /```dot/);
  assert.match(markdown, /I: 詩詞漢字文檔/);
  assert.match(markdown, /O: 閩音詩詞MV影片/);
  assert.match(markdown, /M: 漢字標音工具/);
  assert.match(markdown, /M0:e -> A1:w/);
  assert.match(markdown, /### A2 製作閩南話誦讀語音/);
  assert.doesNotMatch(markdown, /```mermaid/);
  assert.match(markdown, /<B>閩音詩詞MV産生器<\/B>/);
  assert.match(markdown, /詩詞漢字文檔/);
  assert.match(markdown, /製作漢字標音網頁/);
  assert.match(markdown, /minnan-voice/);
  assert.doesNotMatch(markdown, /預算|時程|利害關係人/);
});

test("空白模型仍可產生企劃書並指出缺漏", () => {
  const markdown = renderPlanningDocument(createBlankModel("新系統"));
  assert.match(markdown, /^# 新系統 系統企劃書/m);
  assert.match(markdown, /模型尚未記載系統目的說明/);
  assert.match(markdown, /目前尚未分解子功能/);
  assert.match(markdown, /尚未將系統分解為子功能/);
  assert.match(markdown, /A-0 尚未列出輸入/);
  assert.match(markdown, /A-0 尚未列出輸出/);
  assert.match(markdown, /A-0 尚未列出控制/);
  assert.match(markdown, /A-0 尚未列出機制/);
  assert.match(markdown, /目前只有 A-0 黑箱/);
  assert.match(markdown, /## 附錄/);
  assert.match(markdown, /```dot/);
  assert.match(markdown, /新系統/);
  assert.match(markdown, />A0　</);
  assert.doesNotMatch(markdown, /閩音詩詞MV産生器/);
});

test("再分解後的企劃書會列入下一層活動", () => {
  const markdown = renderPlanningDocument(decomposeActivity(loadSampleModel(), "A1", 3));
  assert.match(markdown, /A11 /);
  assert.match(markdown, /下一層分解：A1/);
  assert.match(markdown, /### A1 /);
  assert.match(markdown, /## 附錄/);
  assert.match(markdown, /A11/);
});

test("專案 YAML 可來回轉換並保留附註", () => {
  const model = loadSampleModel();
  model.diagrams.A0.activities[0].note = "先完成標音網頁";
  const dumped = dumpProjectYaml(model);
  const roundtrip = projectToModel(parseProjectTree(dumped));
  assert.equal(roundtrip.systemName, "閩音詩詞MV産生器");
  assert.equal(roundtrip.diagrams.A0.activities.length, 4);
  assert.equal(roundtrip.diagrams.A0.activities[0]?.note, "先完成標音網頁");
  assert.equal(modelToProject(roundtrip).process.length, 4);
});

test("本圖檢核在範例機制已下放時不再列出未分配", () => {
  const issues = analyzeCurrent(loadSampleModel(), "A0").issues.map((issue) => issue.msg);
  assert.equal(issues.some((msg) => msg.includes("語音合成器")), false);
  assert.equal(issues.some((msg) => msg.includes("未分配")), false);
});

test("有附註時企劃書會列入附註，且仍保留 Graphviz 附錄", () => {
  const model = loadSampleModel();
  model.note = "系統邊界說明";
  model.diagrams["A-0"].activities[0].note = "系統邊界說明";
  const markdown = renderPlanningDocument(model);
  assert.match(markdown, /系統附註：系統邊界說明/);
  assert.match(markdown, /## 附錄/);
  assert.match(markdown, /以下 IDEF0 塑模圖，由 Graphviz 繪製而成。/);
  assert.equal(PLANNING_DOCUMENT_FILENAME, "系統企劃書.md");
});

test("範本二依上傳企劃書範本產生表格、圖檔與檢核清單", () => {
  const model = loadSampleModel();
  const markdown = renderPlanningTemplate2(model, { date: new Date(2026, 11, 21) });
  assert.equal(PLANNING_TEMPLATE2_FILENAME, "系統企劃書.md");
  assert.match(markdown, /^# 《閩音詩詞MV産生器》系統企劃書/m);
  assert.match(markdown, /編製日期　2026-12-21/);
  assert.match(markdown, /## 1\. 企劃摘要/);
  assert.match(markdown, /系統接收「詩詞漢字文檔」，交付「閩音詩詞MV影片」。/);
  assert.match(markdown, /第一層包含 4 項作業。全案共 10 項子功能，其中 8 項尚未再分解。/);
  assert.match(markdown, /!\[A-0 系統概觀\]\(\.\/imgs\/a-0\.svg\)/);
  assert.match(markdown, /\| I1 \| 輸入 \| 詩詞漢字文檔 \| .txt檔案 \|/);
  assert.match(markdown, /\| C1 \| 控制 \| 漢字標音轉換指引 \| 作業指導書 \|/);
  assert.match(markdown, /## 3\. 功能架構與資訊流/);
  assert.match(markdown, /!\[A0 作業分解圖\]\(\.\/imgs\/a0\.svg\)/);
  assert.match(markdown, /!\[A2 作業分解圖\]\(\.\/imgs\/a2\.svg\)/);
  assert.match(markdown, /\| A1 \| 漢字標音網頁 \| \.html 檔案 \| A2 \| 輸入 \|/);
  assert.match(markdown, /#### A4　製作閩音詩詞MV影片/);
  assert.match(markdown, /\*\*執行階段與時程\*\*　待確認/);
  assert.match(markdown, /- \[ \] O1　確認A4能產出「閩音詩詞MV影片」，並核對交付格式為 \.mp4檔案。/);
  assert.match(markdown, /a300\.py/);
  assert.match(markdown, /!\[A1 作業分解圖\]\(\.\/imgs\/a1\.svg\)/);
  assert.doesNotMatch(markdown, /```dot/);
  assert.doesNotMatch(markdown, /## 附錄/);

  const files = planningTemplate2Files(model, { date: new Date(2026, 11, 21) });
  assert.equal(files[0]?.[0], "系統企劃書.md");
  assert.equal(files[1]?.[0], "imgs/a-0.svg");
  assert.equal(files[2]?.[0], "imgs/a0.svg");
  assert.equal(files[3]?.[0], "imgs/a1.svg");
  assert.match(files[1]?.[1] ?? "", /fill="white"/);
  assert.match(files[1]?.[1] ?? "", /I1  詩詞漢字文檔 \(.txt檔案\)/);
  assert.match(files[2]?.[1] ?? "", /漢字標音網頁 \(\.html 檔案\)/);
  assert.match(files[2]?.[1] ?? "", /class="jump"/);
  assert.match(files[3]?.[1] ?? "", /標注漢字讀音/);
});

test("範本二在空白模型仍可產生企劃書", () => {
  const markdown = renderPlanningTemplate2(createBlankModel("新系統"), {
    date: new Date(2026, 11, 21),
  });
  assert.match(markdown, /^# 《新系統》系統企劃書/m);
  assert.match(markdown, /目前已建立系統概觀，尚未分解作業。/);
  assert.match(markdown, /尚無子圖。/);
  assert.match(markdown, /尚未定義系統輸出，請先確認交付項目。/);
});

test("圖面滾輪：一般滾輪上下捲動、Shift 左右捲動、Ctrl 縮放", () => {
  assert.deepEqual(
    interpretViewportWheel({
      ctrlKey: false,
      shiftKey: false,
      deltaX: 0,
      deltaY: -120,
    }),
    { type: "pan", dx: 0, dy: 120 },
  );
  assert.deepEqual(
    interpretViewportWheel({
      ctrlKey: false,
      shiftKey: false,
      deltaX: 0,
      deltaY: 120,
    }),
    { type: "pan", dx: 0, dy: -120 },
  );
  assert.deepEqual(
    interpretViewportWheel({
      ctrlKey: false,
      shiftKey: true,
      deltaX: 0,
      deltaY: -120,
    }),
    { type: "pan", dx: 120, dy: 0 },
  );
  assert.deepEqual(
    interpretViewportWheel({
      ctrlKey: false,
      shiftKey: true,
      deltaX: 0,
      deltaY: 120,
    }),
    { type: "pan", dx: -120, dy: 0 },
  );
  assert.deepEqual(
    interpretViewportWheel({
      ctrlKey: false,
      shiftKey: true,
      deltaX: -120,
      deltaY: 0,
    }),
    { type: "pan", dx: 120, dy: 0 },
  );
  assert.deepEqual(
    interpretViewportWheel({
      ctrlKey: false,
      shiftKey: true,
      deltaX: 120,
      deltaY: 0,
    }),
    { type: "pan", dx: -120, dy: 0 },
  );
  assert.deepEqual(
    interpretViewportWheel({
      ctrlKey: true,
      shiftKey: false,
      deltaX: 0,
      deltaY: -120,
    }),
    { type: "zoom", factor: 1.12 },
  );
  assert.deepEqual(
    interpretViewportWheel({
      ctrlKey: true,
      shiftKey: true,
      deltaX: 120,
      deltaY: 0,
    }),
    { type: "zoom", factor: 1 / 1.12 },
  );
});

test("工作臺邊界 ICOM 寫成代號加名稱，同層內部輸出寫成活動編號", () => {
  const model = loadSampleModel();
  const context = renderDiagramSvg(model, "A-0");
  assert.match(context, /I1 詩詞漢字文檔 \(.txt檔案\)/);
  assert.match(context, /C1 漢字標音轉換指引 \(作業指導書\)/);
  assert.match(context, /O1 閩音詩詞MV影片 \(\.mp4檔案\)/);
  assert.match(context, /M1 漢字標音工具 \(App\)/);
  assert.match(context, /M2 影片合成器 \(App\)/);
  assert.match(context, /M3 語音合成器 \(App\)/);
  assert.match(context, /M4 字幕合成器 \(App\)/);
  assert.doesNotMatch(context, /M1 漢字標音工具 App/);
  assert.doesNotMatch(context, /I: /);
  assert.doesNotMatch(context, /I1:/);

  const child = renderDiagramSvg(model, "A0");
  assert.match(child, /I1 詩詞漢字文檔 \(.txt檔案\)/);
  assert.match(child, /C1 漢字標音轉換指引 \(作業指導書\)/);
  assert.match(child, /O1 閩音詩詞MV影片 \(\.mp4檔案\)/);
  assert.match(child, /M1 漢字標音工具 \(App\)/);
  assert.match(child, /M3 語音合成器 \(App\)/);
  assert.match(child, /A1\.O1 漢字標音網頁 \(\.html 檔案\)/);
  assert.match(child, /A3\.O1 圖形化漢字標音字幕 \(\.png檔案\)/);
  assert.doesNotMatch(child, /I1 漢字標音網頁/);
  assert.doesNotMatch(child, />O1 漢字標音網頁/);
  assert.doesNotMatch(child, /M1 漢字標音工具 App/);
  assert.match(child, />A1</);
  assert.match(child, />A4</);

  const nested = renderDiagramSvg(model, "A2");
  assert.match(nested, /I1 漢字標音網頁 \(\.html 檔案\)/);
  assert.match(nested, /C1 漢字標音轉換指引 \(作業指導書\)/);
  assert.match(nested, /O1 閩音誦讀語音 \(\.wav檔案\)/);
  assert.match(nested, /O2 閩音誦讀字幕 \(\.srt檔案\)/);
  assert.match(nested, /O3 字幕合成清單 \(\.csv檔案\)/);
  assert.match(nested, /M1 語音合成器 \(App\)/);
  assert.match(nested, /M2 字幕合成器 \(App\)/);
  assert.match(nested, /A21\.O1 漢字音節【合成清單】/);
  assert.match(nested, />A21</);
  assert.match(nested, />A23</);

  model.diagrams["A-0"].activities[0]?.controls.push({
    name: "製作規範",
    type: "文件",
  });
  model.diagrams.A0.activities[0]?.controls.push({
    name: "製作規範",
    type: "文件",
  });
  const controlled = renderDiagramSvg(model, "A0");
  assert.match(controlled, /C2 製作規範 \(文件\)/);
  assert.match(renderDiagramSvg(model, "A-0"), /C2 製作規範 \(文件\)/);
});

test("客戶訂單履行系統範例含 A-0、A0、A2、A21，並補上缺漏控制", () => {
  const model = loadOrderSampleModel();
  assert.equal(model.systemName, "客戶訂單履行系統");
  assert.equal(model.diagrams["A-0"].activities[0]?.controls[0]?.name, "訂單處理政策（含庫存與出貨規則）");
  assert.equal(model.diagrams["A-0"].activities[0]?.mechanisms[0]?.name, "訂單管理／ERP 系統");
  assert.deepEqual(
    Object.keys(model.diagrams).sort(),
    ["A-0", "A0", "A2", "A21"].sort((a, b) => a.localeCompare(b)),
  );
  assert.equal(model.diagrams.A0.activities.map((item) => item.id).join(","), "A1,A2,A3");
  assert.equal(model.diagrams.A2.activities.map((item) => item.id).join(","), "A21,A22,A23");
  assert.equal(model.diagrams.A21.activities.map((item) => item.id).join(","), "A211,A212,A213");

  const a211 = model.diagrams.A21.activities[0];
  const a212 = model.diagrams.A21.activities[1];
  assert.equal(a211?.controls[0]?.code, "C1");
  assert.equal(a212?.controls[0]?.code, "C1");
  assert.equal(
    resolveItem(model, "A21", "control", a211!.controls[0]!).name,
    "訂單處理政策（含庫存與出貨規則）",
  );
  assert.equal(
    resolveItem(model, "A21", "control", a212!.controls[0]!).name,
    "訂單處理政策（含庫存與出貨規則）",
  );
  assert.ok(a211?.outputs.length);
  assert.ok(a212?.outputs.length);
  assert.match(a211?.note ?? "", /補上控制/);
  assert.match(a212?.note ?? "", /補上控制/);

  const context = renderDiagramSvg(model, "A-0");
  assert.match(context, /I1 客戶訂單/);
  assert.match(context, /C1 訂單處理政策（含庫存與出貨規則）/);
  assert.match(context, /C2 服務水準規範（含交期規則）/);
  assert.match(context, /O1 已交付訂單/);
  assert.match(context, /O2 履行紀錄/);
  assert.match(context, /M1 訂單管理／ERP 系統/);
  assert.match(context, /M2 作業人員與物流設備/);
  assert.match(context, />A0</);

  const a0 = renderDiagramSvg(model, "A0");
  assert.match(a0, /I1 客戶訂單/);
  assert.match(a0, /O1 已交付訂單/);
  assert.match(a0, /O2 履行紀錄/);
  assert.match(a0, /M1 訂單管理／ERP 系統/);
  assert.match(a0, /M2 作業人員與物流設備/);
  assert.match(a0, /C1 訂單處理政策（含庫存與出貨規則）/);
  assert.match(a0, /C2 服務水準規範（含交期規則）/);
  assert.match(a0, /已確認訂單/);
  assert.match(a0, /出貨計畫/);
  assert.match(a0, /A1\.O1 已確認訂單/);
  assert.match(a0, /A2\.O1 出貨計畫/);
  assert.doesNotMatch(a0, /I1 已確認訂單/);
  assert.doesNotMatch(a0, />O1 已確認訂單/);
  assert.doesNotMatch(a0, />O1 出貨計畫/);

  const a2 = renderDiagramSvg(model, "A2");
  assert.match(a2, /I1 已確認訂單/);
  assert.match(a2, /O1 出貨計畫/);
  assert.match(a2, /M1 訂單管理／ERP 系統/);
  assert.match(a2, /C1 訂單處理政策（含庫存與出貨規則）/);
  assert.match(a2, /C2 服務水準規範（含交期規則）/);
  assert.match(a2, /庫存確認結果/);
  assert.doesNotMatch(a2, /I1 庫存確認結果/);
  assert.doesNotMatch(a2, />O1 庫存確認結果/);

  const a21 = renderDiagramSvg(model, "A21");
  assert.match(a21, /I1 已確認訂單/);
  assert.match(a21, /O1 庫存確認結果/);
  assert.match(a21, /M1 訂單管理／ERP 系統/);
  assert.match(a21, /C1 訂單處理政策（含庫存與出貨規則）/);
  assert.match(a21, /解析後訂單明細/);
  assert.doesNotMatch(a21, />O1 解析後訂單明細/);
});

test("功能定義選單列出本層輸出與上層的編號 ICOM", () => {
  const model = loadOrderSampleModel();
  const controls = icomPickerOptions(model, "A0", "control");
  assert.deepEqual(
    controls
      .filter((option) => option.code.startsWith("C"))
      .map((option) => `${option.diagram} ${option.label}`),
    [
      "A-0 C1 訂單處理政策（含庫存與出貨規則）",
      "A-0 C2 服務水準規範（含交期規則）",
    ],
  );
  const mechanisms = icomPickerOptions(model, "A0", "mechanism");
  assert.equal(mechanisms[0]?.diagram, "A-0");
  assert.equal(mechanisms[0]?.label, "M1 訂單管理／ERP 系統");
  assert.equal(mechanisms[1]?.label, "M2 作業人員與物流設備");

  const deeper = icomPickerOptions(model, "A2", "input");
  assert.ok(deeper.some((option) => option.diagram === "A2" && option.label.startsWith("A21.O1 ")));
  assert.ok(deeper.some((option) => option.diagram === "A0" && option.label === "I1 已確認訂單"));
  assert.equal(
    deeper.some((option) => option.diagram === "A2" && option.label === "I1 已確認訂單"),
    false,
  );
  assert.ok(deeper.some((option) => option.diagram === "A-0" && option.label === "I1 客戶訂單"));

  const parentControl = controls.find((option) => option.label === "C1 訂單處理政策（含庫存與出貨規則）");
  assert.ok(parentControl);
  const picked = insertIcomFlow("", "control", parentControl!, controls);
  assert.equal(picked, "C1 訂單處理政策（含庫存與出貨規則）");
  assert.equal(
    insertIcomFlow("訂單處理政策（含庫存與出貨規則）", "control", parentControl!, controls),
    "C1 訂單處理政策（含庫存與出貨規則）",
  );
  assert.deepEqual(parseIcomField(picked, "control", controls), [
    { name: "訂單處理政策（含庫存與出貨規則）", type: "" },
  ]);
  assert.deepEqual(parseIcomField("自訂控制 | 文件", "control", controls), [
    { name: "自訂控制", type: "文件" },
  ]);
});

test("未分配檢核寫出 ICOM 編號與型態", () => {
  let model = decomposeActivity(loadSampleModel(), "A1", 3);
  for (const id of ["A11", "A12", "A13"]) {
    model = updateActivity(model, "A1", id, (activity) => ({
      ...activity,
      controls: [],
    }));
  }
  const issues = analyzeCurrent(model, "A1").issues.map((issue) => issue.msg);
  assert.equal(
    issues.includes("未分配 C1 控制 · 漢字標音轉換指引 (作業指導書)"),
    true,
  );
});

test("同層輸出改型態後，以編號連接的輸入跟著更新", () => {
  let model = loadSampleModel();
  assert.equal(model.diagrams.A0.activities[1]?.inputs[0]?.code, "A1.O1");
  const before = findActivity(model, "A1")!.activity;
  model = updateActivity(model, "A0", "A1", (activity) => ({
    ...activity,
    outputs: activity.outputs.map((item, index) =>
      index === 0 ? { name: item.name, type: ".html檔案" } : item,
    ),
  }));
  model = canonicalizeModel(remapSameLayerOutputCodes(model, "A0", "A1", before.outputs.map((_, i) => i)));
  assert.equal(model.diagrams.A0.activities[1]?.inputs[0]?.code, "A1.O1");
  assert.equal(
    typeName(
      model,
      resolveItem(model, "A0", "input", model.diagrams.A0.activities[1]!.inputs[0]!).type,
    ),
    ".html檔案",
  );
  assert.equal(
    typeName(
      model,
      resolveItem(model, "A0", "input", model.diagrams.A0.activities[2]!.inputs[2]!).type,
    ),
    ".html檔案",
  );
  const issues = analyzeCurrent(model, "A0").issues.map((issue) => issue.msg).join("\n");
  assert.doesNotMatch(issues, /內部型別不一致/);
  assert.match(renderDiagramSvg(model, "A0"), /A1\.O1 漢字標音網頁 \(\.html檔案\)/);

  const inputs = icomPickerOptions(model, "A0", "input", "A3");
  assert.ok(inputs.some((option) => option.diagram === "A0" && option.label === "A1.O1 漢字標音網頁 (.html檔案)"));
  const nested = icomPickerOptions(model, "A2", "input", "A22");
  assert.equal(nested[0]?.diagram, "A2");
  assert.match(nested[0]?.label ?? "", /^A21\.O1 /);
  assert.ok(nested.some((option) => option.diagram === "A0" && option.label.startsWith("I1 漢字標音網頁")));
});

test("範本二會列入再分解的子圖", () => {
  const markdown = renderPlanningTemplate2(decomposeActivity(loadSampleModel(), "A1", 3), {
    date: new Date(2026, 11, 21),
  });
  assert.match(markdown, /### A1　製作漢字標音網頁/);
  assert.match(markdown, /!\[A1 作業分解圖\]\(\.\/imgs\/a1\.svg\)/);
  assert.match(markdown, /A11/);
});

test("下層邊界 ICOM 只存編號，上層改名後下層跟著更新", () => {
  let model = loadSampleModel();
  const a1 = model.diagrams.A0.activities[0];
  const a4 = model.diagrams.A0.activities[3];
  assert.equal(a1?.inputs[0]?.code, "I1");
  assert.equal(a1?.inputs[0]?.name, "");
  assert.equal(a4?.outputs[0]?.code, "O1");
  assert.equal(a4?.mechanisms[0]?.code, "M2");
  assert.equal(model.diagrams.A0.activities[1]?.outputs[0]?.name, "閩音誦讀語音");
  assert.equal(model.diagrams.A0.activities[1]?.outputs[0]?.code, undefined);
  assert.equal(model.diagrams.A0.activities[1]?.mechanisms[0]?.code, "M3");
  const before = findActivity(model, "A0")!.activity;
  model = updateActivity(model, "A-0", "A0", (activity) => ({
    ...activity,
    mechanisms: activity.mechanisms.map((item, index) =>
      index === 2 ? { name: "TTS API", type: "" } : item,
    ),
  }));
  model = canonicalizeModel(remapChildIcomCodes(model, "A0", {
    input: before.inputs.map((_, i) => i),
    output: before.outputs.map((_, i) => i),
    control: before.controls.map((_, i) => i),
    mechanism: before.mechanisms.map((_, i) => i),
  }));
  assert.equal(model.diagrams["A-0"].activities[0]?.mechanisms[2]?.name, "TTS API");
  assert.equal(model.diagrams.A0.activities[1]?.mechanisms[0]?.code, "M3");
  assert.equal(
    resolveItem(model, "A0", "mechanism", model.diagrams.A0.activities[1]!.mechanisms[0]!).name,
    "TTS API",
  );
  assert.equal(
    resolveItem(model, "A2", "mechanism", model.diagrams.A2.activities[0]!.mechanisms[0]!).name,
    "TTS API",
  );
  const contextSvg = renderDiagramSvg(model, "A-0");
  const svg = renderDiagramSvg(model, "A0");
  const nestedSvg = renderDiagramSvg(model, "A2");
  assert.match(contextSvg, /M3 TTS API/);
  assert.match(svg, /M3 TTS API/);
  assert.match(nestedSvg, /M1 TTS API/);
  assert.doesNotMatch(contextSvg, /語音合成器/);
  assert.doesNotMatch(svg, /語音合成器/);
  assert.doesNotMatch(nestedSvg, /語音合成器/);
  assert.doesNotMatch(svg, /上下層型別不一致/);
  const issues = analyzeCurrent(model, "A0").issues.map((issue) => issue.msg).join("\n");
  assert.doesNotMatch(issues, /語音合成器/);
  assert.doesNotMatch(issues, /上下層型別不一致/);
});

test("舊檔下層仍寫名稱時會遷移成 ICOM 編號", () => {
  const model = parseImportedYaml([
    {
      name: "a-0.yaml",
      text: `name: 閩音詩詞MV産生器
inputs:
  - name: 詩詞漢字文檔
    type: .xls檔案
outputs:
  - name: 閩音詩詞MV影片
    type: .mp4檔案
controls: []
mechanisms:
  - name: 漢字標音工具
    type: App
`,
    },
    {
      name: "a0.yaml",
      text: `diagram: 閩音詩詞MV産生器
process:
  - id: 1
    name: 製作漢字標音網頁
    inputs:
      - name: 詩詞漢字文檔
        type: .xls檔案
    outputs:
      - name: 漢字標音網頁
        type: HTML檔案
    controls: []
    mechanisms:
      - name: 漢字標音工具
        type: App
`,
    },
  ]);
  assert.equal(model.diagrams.A0.activities[0]?.inputs[0]?.code, "I1");
  const dumped = dumpProjectYaml(model);
  assert.match(dumped, /(?:^|\n)\s*-\s+I1\s*(?:\n|$)/);
  assert.doesNotMatch(
    dumped,
    /process:[\s\S]*name: 詩詞漢字文檔/,
  );
  const roundtrip = projectToModel(parseProjectTree(dumped));
  assert.equal(roundtrip.diagrams.A0.activities[0]?.inputs[0]?.code, "I1");
  assert.equal(
    resolveItem(roundtrip, "A0", "input", roundtrip.diagrams.A0.activities[0]!.inputs[0]!).name,
    "詩詞漢字文檔",
  );
});

test("新增前置與後續作業會連續重編並保留連線", () => {
  const model = loadSampleModel();
  const before = insertProcess(model, "A1", "A12", "before");
  assert.deepEqual(
    before.diagrams.A1.activities.map((activity) => activity.id),
    ["A11", "A12", "A13", "A14"],
  );
  assert.equal(before.diagrams.A1.activities[1]?.name, "");
  assert.equal(before.diagrams.A1.activities[2]?.name, "校訂漢字讀音");
  assert.equal(before.diagrams.A1.activities[3]?.name, "製作標音網頁");
  assert.equal(before.diagrams.A1.activities[2]?.inputs[0]?.code, "A11.O1");
  assert.equal(before.diagrams.A1.activities[3]?.inputs[0]?.code, "A13.O1");

  const after = insertProcess(model, "A1", "A12", "after");
  assert.deepEqual(
    after.diagrams.A1.activities.map((activity) => activity.id),
    ["A11", "A12", "A13", "A14"],
  );
  assert.equal(after.diagrams.A1.activities[1]?.name, "校訂漢字讀音");
  assert.equal(after.diagrams.A1.activities[2]?.name, "");
  assert.equal(after.diagrams.A1.activities[3]?.name, "製作標音網頁");
  assert.equal(after.diagrams.A1.activities[3]?.inputs[0]?.code, "A12.O1");
});

test("上層輸出不另編同層代號，本層輸出填完即編號", () => {
  const model = loadSampleModel();
  const svg = renderDiagramSvg(model, "A1");
  assert.match(svg, /O1 漢字標音網頁 \(\.html 檔案\)/);
  assert.doesNotMatch(svg, /A13\.O1/);
  assert.match(svg, /A11\.O1 【漢字注音】工作表 \(\.xls檔案\)/);
  assert.match(svg, /A12\.O1 已校對【漢字注音】工作表 \(\.xls檔案\)/);

  let edited = updateActivity(model, "A1", "A11", (activity) => ({
    ...activity,
    outputs: [],
  }));
  edited = canonicalizeModel(edited);
  edited = updateActivity(edited, "A1", "A11", (activity) => ({
    ...activity,
    outputs: [{ name: "【漢字注音】工作表", type: "1" }],
  }));
  edited = canonicalizeModel(edited);
  const editedSvg = renderDiagramSvg(edited, "A1");
  assert.match(editedSvg, /A11\.O1 【漢字注音】工作表 \(\.xls檔案\)/);
  assert.doesNotMatch(editedSvg, /O\? 【漢字注音】工作表/);
});

test("只在本層顯現會保存並在匯入後仍留在本層", () => {
  let model = loadSampleModel();
  model = updateActivity(model, "A1", "A12", (activity) => ({
    ...activity,
    mechanisms: [{ name: "a300.py", type: "5" }],
  }));
  model = canonicalizeModel(model);
  const issues = analyzeCurrent(model, "A1").issues;
  const local = issues.find((issue) => issue.msg.includes("a300.py"));
  assert.ok(local);
  assert.match(local!.msg, /上層未列 M 機制/);
  model = markLocalOnly(model, "A1", local!);
  assert.equal(
    analyzeCurrent(model, "A1").issues.some((issue) => issue.msg.includes("a300.py")),
    false,
  );
  assert.equal(
    model.diagrams["A-0"].activities[0]?.mechanisms.some((item) => item.name === "a300.py"),
    false,
  );
  const dumped = dumpProjectYaml(model);
  assert.match(dumped, /local: true/);
  const roundtrip = projectToModel(parseProjectTree(dumped));
  assert.equal(
    roundtrip.diagrams.A1.activities[1]?.mechanisms[0]?.local,
    true,
  );
  assert.equal(
    analyzeCurrent(roundtrip, "A1").issues.some((issue) => issue.msg.includes("a300.py")),
    false,
  );
});

test("只在本層顯現後機制改畫通道括號與本層編號", () => {
  let model = loadSampleModel();
  model = updateActivity(model, "A1", "A12", (activity) => ({
    ...activity,
    mechanisms: [{ name: "a300.py", type: "5" }],
  }));
  model = canonicalizeModel(model);
  const issue = analyzeCurrent(model, "A1").issues.find((item) => item.msg.includes("a300.py"));
  assert.ok(issue);
  model = markLocalOnly(model, "A1", issue!);
  const svg = renderDiagramSvg(model, "A1");
  assert.match(svg, />A1\.M1 a300\.py \(App\)</);
  assert.match(svg, />\( \)</);
  assert.doesNotMatch(svg, /\(A1\.M1 a300\.py \(App\)\)/);
  assert.doesNotMatch(svg, /M\? a300\.py/);
  assert.doesNotMatch(svg, /A12\.M1/);
  const layout = layoutDiagram(model, "A1");
  const tunnel = layout.arrows.find((arrow) => arrow.id.includes("a300.py"));
  assert.ok(tunnel);
  assert.equal(tunnel!.tunnel, true);
  assert.equal(tunnel!.points.at(-1)?.y, layout.boxes[1]?.y + layout.boxes[1]?.h);
  const tunnelLabel = layout.labels.find((label) => label.text === "A1.M1 a300.py (App)");
  assert.ok(tunnelLabel);
  assert.equal(tunnelLabel!.anchor, "middle");
  assert.equal(tunnelLabel!.x, tunnel!.points[0]?.x);
});

test("上層機制分支保留邊界主線並寫出分支編號", () => {
  let model = loadSampleModel();
  model = updateActivity(model, "A1", "A11", (activity) => ({
    ...activity,
    mechanisms: [{ name: "a100.py", type: "5", branch: "M1" }],
  }));
  model = updateActivity(model, "A1", "A12", (activity) => ({
    ...activity,
    mechanisms: [{ name: "a300.py", type: "5", branch: "M1" }],
  }));
  model = updateActivity(model, "A1", "A13", (activity) => ({
    ...activity,
    mechanisms: [{ name: "a400.py", type: "5", branch: "M1" }],
  }));
  model = canonicalizeModel(model);
  assert.equal(model.diagrams.A1.activities[0]?.mechanisms[0]?.branch, "M1");
  assert.equal(model.diagrams.A1.activities[0]?.mechanisms[0]?.name, "a100.py");
  const svg = renderDiagramSvg(model, "A1");
  assert.match(svg, /M1 漢字標音工具 \(App\)/);
  assert.match(svg, /M1\.1 a100\.py \(App\)/);
  assert.match(svg, /M1\.2 a300\.py \(App\)/);
  assert.match(svg, /M1\.3 a400\.py \(App\)/);
  const layout = layoutDiagram(model, "A1");
  const trunk = layout.arrows.find((arrow) => arrow.id === "branch-trunk-M1");
  assert.ok(trunk);
  assert.equal(trunk!.solid, true);
  assert.equal(trunk!.points[0]?.y, trunk!.points[1]?.y);
  assert.equal(trunk!.points[0]?.x, 12);
  const a11 = layout.labels.filter(
    (label) => label.kind === "mechanism" && label.id.includes("A11"),
  );
  assert.deepEqual(
    a11.map((label) => label.text),
    ["M1.1 a100.py (App)"],
  );
  assert.equal(
    layout.labels.filter((label) => label.text === "M1 漢字標音工具 (App)").length,
    1,
  );
  const branchArrows = layout.arrows.filter((arrow) => arrow.id.startsWith("branch-"));
  assert.ok(branchArrows.length >= 4);
  assert.ok(branchArrows.every((arrow) => arrow.solid));
  const mechanismLines = [...svg.matchAll(/<(?:line|path)[^>]*stroke="#7dcea0"[^>]*>/g)].map(
    (match) => match[0],
  );
  const solidMechanism = mechanismLines.filter((line) => !line.includes("stroke-dasharray"));
  assert.ok(solidMechanism.length >= 4);
  const dumped = dumpProjectYaml(model);
  assert.match(dumped, /branch: M1/);
  const roundtrip = projectToModel(parseProjectTree(dumped));
  assert.equal(roundtrip.diagrams.A1.activities[1]?.mechanisms[0]?.branch, "M1");
  assert.equal(roundtrip.diagrams.A1.activities[1]?.mechanisms[0]?.name, "a300.py");
  assert.match(renderDiagramSvg(roundtrip, "A1"), /M1\.2 a300\.py \(App\)/);
  const issues = analyzeCurrent(model, "A1").issues.map((issue) => issue.msg).join("\n");
  assert.doesNotMatch(issues, /上層未列 M 機制 · a300\.py/);
  assert.doesNotMatch(issues, /未分配 M1/);
});

test("切換開啟對話框預設為專案檔案並提供三種檔案類型", () => {
  assert.equal(SWITCH_FILE_PATTERN, "專案*.yaml");
  assert.deepEqual(
    SWITCH_OPEN_FILTERS.map((filter) => filter.description),
    ["專案檔案 (專案*.yaml)", "YAML檔案 (*.yaml)", "所有檔案 (*.*)"],
  );
  assert.equal(SWITCH_OPEN_FILTERS[2]?.description, "所有檔案 (*.*)");
  assert.match(SWITCH_OPEN_FILTERS[2]?.description ?? "", /\*\.\*/);
  const allFiles = SWITCH_OPEN_FILTERS[2]?.accept["*/*"] ?? [];
  assert.ok(allFiles.includes(".txt"));
  assert.ok(allFiles.includes(".yaml"));
  assert.equal(switchOpenOptions().id, WORK_PICKER_ID);
});

test("切換後的工作目錄會成為匯出與企劃書另存的預設位置", () => {
  const switched = { kind: "file" } as FileSystemHandle;
  const previous = { kind: "directory" } as FileSystemHandle;
  assert.equal(workPickerStart({ anchor: switched, directory: previous }), switched);
  assert.equal(workPickerStart({ directory: previous }), previous);
  assert.equal(workPickerStart({}), undefined);
  const save = savePickerOptions("a0.svg", switched);
  assert.equal(save.id, WORK_PICKER_ID);
  assert.equal(save.suggestedName, "a0.svg");
  assert.equal(save.startIn, switched);
  assert.equal(savePickerOptions("系統企劃書.md").startIn, undefined);
  assert.equal(exportSuggestedName("SVG", "a-0"), "a-0.svg");
  assert.equal(exportSuggestedName("Markdown", "a0"), "a0.md");
  assert.equal(exportSuggestedName("zip", "a0"), "a0.zip");
  assert.equal(IMGS_FOLDER_NAME, "imgs");
  assert.equal(exportUsesImgsFolder("SVG"), true);
  assert.equal(exportUsesImgsFolder("PNG"), true);
  assert.equal(exportUsesImgsFolder("DOT"), true);
  assert.equal(exportUsesImgsFolder("Graphviz"), true);
  assert.equal(exportUsesImgsFolder("Markdown"), false);
  assert.equal(exportUsesImgsFolder("zip"), false);
  assert.equal(exportUsesImgsFolder("本層 YAML"), false);
});

test("取得工作目錄權限後會先檢查 imgs，沒有才建立", async () => {
  const created: string[] = [];
  const missing = {
    async resolve() {
      return ["專案.yaml"];
    },
    async getDirectoryHandle(name: string, options?: { create?: boolean }) {
      if (name !== "imgs") throw new DOMException("missing", "NotFoundError");
      if (!options?.create) throw new DOMException("missing", "NotFoundError");
      created.push(name);
      return { name, kind: "directory" };
    },
  } as unknown as FileSystemDirectoryHandle;
  const file = { name: "專案.yaml", kind: "file" } as FileSystemFileHandle;
  assert.equal(await directoryContainingFile(missing, file), missing);
  assert.equal(await imgsDirectoryExists(missing), false);
  const made = await ensureImgsDirectory(missing);
  assert.equal(made?.name, "imgs");
  assert.deepEqual(created, ["imgs"]);

  const existing = {
    async getDirectoryHandle(name: string, options?: { create?: boolean }) {
      if (options?.create) created.push("recreated");
      return { name, kind: "directory" };
    },
  } as unknown as FileSystemDirectoryHandle;
  assert.equal(await imgsDirectoryExists(existing), true);
  const kept = await ensureImgsDirectory(existing);
  assert.equal(kept?.name, "imgs");
  assert.deepEqual(created, ["imgs"]);
});

test("另存 Markdown 時可把同批 SVG 嵌進文件", () => {
  const files: [string, string][] = [
    ["a0.md", "![A0](./imgs/a0.svg)\n"],
    ["imgs/a0.svg", "<svg></svg>"],
  ];
  const embedded = embedCompanionImages(files);
  assert.match(embedded, /data:image\/svg\+xml/);
  assert.doesNotMatch(embedded, /\.\/imgs\/a0\.svg/);
  assert.equal(payloadForSavedName([["a0.svg", "<svg/>"]], "a0.svg"), "<svg/>");
  assert.match(String(payloadForSavedName(files, "a0.md")), /data:image\/svg\+xml/);
});

function exampleYaml(name: string) {
  return readFileSync(new URL(`../../../examples/idef0/${name}.yaml`, import.meta.url), "utf8");
}

test("MV 內建範例與發行檔內容一致", () => {
  assert.equal(SAMPLE_MV_YAML.trim(), exampleYaml("mv").trim());
});

test("入門專案匯入再儲存保留子圖與流程參照", () => {
  const model = parseImportedYaml([{ name: "minimal.yaml", text: exampleYaml("minimal") }]);
  const saved = dumpProjectYaml(model);
  const reopened = projectToModel(parseProjectTree(saved));
  assert.equal(reopened.diagrams.A1.activities[0].id, "A11");
  assert.equal(reopened.diagrams.A0.activities[1].inputs[0].code, "A1.O1");
  assert.equal(reopened.diagrams.A1.activities[1].outputs[0].code, "O1");
  assert.deepEqual(verifyModel(reopened).filter((issue) => issue.severity !== "ok"), []);
  assert.equal(dumpProjectYaml(reopened), saved);
});

test("完整專案禁止與其他檔案混合匯入", () => {
  const project = { name: "完整.yaml", text: exampleYaml("minimal") };
  const layer = { name: "A-0.yaml", text: "name: 範例\ninputs: []" };
  for (const files of [[project, layer], [layer, project], [project, project]]) {
    assert.throws(() => parseImportedYaml(files), /單獨匯入.*完整.yaml/);
  }
});

test("分層匯入拒絕重複圖層並指出檔名", () => {
  for (const [node, text] of [
    ["A-0", "name: 範例\ninputs: []"],
    ["A0", "diagram: 範例\nprocess: [{ name: 登錄 }]"],
  ]) {
    assert.throws(() => parseImportedYaml([{ name: "甲.yaml", text }, { name: "乙.yaml", text }]),
      new RegExp(node + " 重複.*甲.yaml.*乙.yaml"));
  }
});

test("完整專案拒絕重複的型態編號或名稱", () => {
  const prefix = "name: 範例\nprocess: []\ntypes:\n  - { id: 1, name: 文件 }\n  - ";
  assert.throws(() => parseProjectTree(prefix + '{ id: "1", name: 人員 }'), /型態編號重複：1/);
  assert.throws(() => parseProjectTree(prefix + "{ id: 2, name: 文件 }"), /型態名稱重複：文件/);
});

function minimalModel() {
  return projectToModel(parseProjectTree(exampleYaml("minimal")));
}

test("插入、移動及刪除前一作業後，同層和子圖參照跟著原作業", () => {
  const original = minimalModel();
  const snapshot = dumpProjectYaml(original);
  const inserted = insertProcess(original, "A0", "A1", "before", "前置");
  assert.equal(inserted.diagrams.A0.activities[2].inputs[0].code, "A2.O1");
  assert.equal(inserted.diagrams.A2.activities[1].inputs[0].code, "A21.O1");
  const moved = moveProcess(inserted, "A0", "A2", 1);
  assert.equal(moved.diagrams.A0.activities[1].inputs[0].code, "A3.O1");
  assert.equal(moved.diagrams.A3.activities[1].inputs[0].code, "A31.O1");
  const deleted = removeProcess(moved, "A0", "A1");
  assert.equal(deleted.diagrams.A0.activities[0].inputs[0].code, "A2.O1");
  assert.equal(deleted.diagrams.A2.activities[1].inputs[0].code, "A21.O1");
  assert.equal(dumpProjectYaml(moveProcess(deleted, "A0", "A2", -1)), snapshot);
  assert.equal(dumpProjectYaml(original), snapshot);
});

test("輸入或控制仍參照來源時，刪除作業不改動模型", () => {
  const model = minimalModel();
  assert.equal(removeProcess(model, "A0", "A1"), model);
  const consumer = model.diagrams.A0.activities[1];
  consumer.controls = consumer.inputs;
  consumer.inputs = [];
  assert.equal(removeProcess(model, "A0", "A1"), model);
  consumer.controls = [];
  const next = removeProcess(model, "A0", "A1");
  assert.equal(next.diagrams.A1, undefined);
  assert.equal(next.diagrams.A0.activities[0].name, "確認訂單");
  assert.ok(model.diagrams.A1);
});

test("同名輸出重排時按原列更新輸入、控制及下層輸出，禁止刪除後遞補", () => {
  const model = minimalModel();
  const [source, consumer] = model.diagrams.A0.activities;
  source.outputs.unshift({ ...source.outputs[0] });
  consumer.controls = [{ ...consumer.inputs[0] }];
  const origins = { input: [0], control: [0], output: [undefined, 0], mechanism: [0] };
  const child = remapChildIcomCodes(model, "A1", origins);
  const next = remapSameLayerOutputCodes(child, "A0", "A1", origins.output);
  assert.equal(next.diagrams.A1.activities[1].outputs[0].code, "O2");
  assert.equal(next.diagrams.A0.activities[1].inputs[0].code, "A1.O2");
  assert.equal(next.diagrams.A0.activities[1].controls[0].code, "A1.O2");
  assert.throws(() => remapSameLayerOutputCodes(model, "A0", "A1", [1]), /A2 仍參照 A1.O1/);
  assert.throws(() => remapChildIcomCodes(model, "A1", { ...origins, output: [1] }), /A12 仍參照 A1.O1/);
});

test("上層 ICOM 重排涵蓋分支、一般參照及下一層解析", () => {
  const model = minimalModel();
  const root = model.diagrams["A-0"].activities[0];
  for (const items of [root.inputs, root.outputs, root.controls, root.mechanisms]) {
    items.unshift({ name: "新增", type: "1" });
  }
  model.diagrams.A0.activities[1].controls = [{ name: "分支", type: "2", branch: "C1" }];
  const order = [undefined, 0];
  const next = remapChildIcomCodes(model, "A0", {
    input: order, output: order, control: order, mechanism: order,
  });
  const [first, second] = next.diagrams.A0.activities;
  assert.equal(first.inputs[0].code, "I2");
  assert.equal(first.controls[0].code, "C2");
  assert.equal(first.mechanisms[0].code, "M2");
  assert.equal(second.controls[0].branch, "C2");
  assert.equal(second.outputs[0].code, "O2");
  assert.equal(resolveItem(next, "A1", "input", next.diagrams.A1.activities[0].inputs[0]).name, "原始訂單");
});
