import assert from "node:assert/strict";
import test from "node:test";
import { loadSampleModel, SAMPLE_A0_YAML, SAMPLE_A_MINUS_0_YAML } from "./sample";
import { parseImportedYaml, dumpAMinus0Yaml, dumpDecompositionYaml } from "./yaml";
import { verifyCurrent, verifyModel } from "./verify";
import { renderDiagramSvg } from "./render-svg";
import { renderDiagramDot } from "./render-dot";
import { renderDiagramMermaid } from "./render-mermaid";
import { layoutDiagram, type LayoutBox, type Point } from "./layout";
import { decomposeActivity } from "./model";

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

test("可解析使用者提供的 A-0 與 A0 YAML", () => {
  const model = parseImportedYaml([
    { name: "a-0.yaml", text: SAMPLE_A_MINUS_0_YAML },
    { name: "a0.yaml", text: SAMPLE_A0_YAML },
  ]);
  assert.equal(model.systemName, "閩音詩詞MV産生器");
  assert.equal(model.diagrams["A-0"].activities[0]?.inputs[0]?.name, "漢字注音工作表");
  assert.equal(model.diagrams.A0.activities.length, 4);
  assert.equal(model.diagrams.A0.activities[3]?.mechanisms[0]?.name, "操作介面");
});

test("範例模型的輸入輸出邊界一致，機制尚未全部下放", () => {
  const model = loadSampleModel();
  const issues = verifyCurrent(model, "A0");
  const messages = issues.map((issue) => issue.message).join("\n");
  assert.match(messages, /影片合成器/);
  assert.match(messages, /語音合成器/);
  assert.match(messages, /字幕合成器/);
  assert.equal(
    issues.some((issue) => issue.code === "Input（輸入）-missing-parent"),
    false
  );
  assert.equal(
    issues.some((issue) => issue.severity === "error" && issue.code.includes("Output")),
    false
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
  assert.match(svg, /漢字注音工作表/);
  assert.doesNotMatch(svg, />A-0</);
  assert.match(svg, / A 7 7 /);
  const inputArrow = layout.arrows.find((arrow) => arrow.id === "ext-in-漢字注音工作表-A1");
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
  assert.match(svg, /漢字注音工作表/);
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
  assert.match(dot, /EXT_MECH_0 -> A4:s/);
  assert.match(dot, /color="#9ec9d6"/);
  assert.match(dot, /color="#7dcea0"/);
  const mermaid = renderDiagramMermaid(model, "A-0");
  assert.match(mermaid, /flowchart LR/);
  assert.match(mermaid, /漢字注音工作表/);
  assert.match(mermaid, /stroke:#9ec9d6/);
  assert.match(mermaid, /stroke:#7dcea0/);
  const downward = renderDiagramMermaid(model, "A0");
  assert.match(downward, /flowchart TD/);
  assert.match(downward, /direction TD/);
  assert.match(downward, /A1 ~~~ A2/);
  assert.match(downward, /stroke:#9ec9d6/);
  assert.match(downward, /stroke:#7dcea0/);
  const sideways = renderDiagramMermaid(model, "A0", "LR");
  assert.match(sideways, /flowchart LR/);
});

test("YAML 匯出後可再匯入", () => {
  const model = loadSampleModel();
  const roundtrip = parseImportedYaml([
    { name: "a-0.yaml", text: dumpAMinus0Yaml(model) },
    { name: "a0.yaml", text: dumpDecompositionYaml(model, "A0") },
  ]);
  assert.equal(roundtrip.diagrams.A0.activities[1]?.outputs.length, 3);
  assert.equal(verifyModel(roundtrip).length > 0, true);
});

test("可把 A1 再分解成下一層", () => {
  const model = decomposeActivity(loadSampleModel(), "A1", 3);
  assert.equal(model.diagrams.A1.activities.length, 3);
  assert.equal(model.diagrams.A1.activities[0]?.id, "A11");
});
