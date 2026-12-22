import { analyzeCurrent, ICOM_AUDIT_LABEL, ICOM_KEYS } from "./analyze";
import { withResolvedIcom } from "./icom-ref";
import { itemKey } from "./model";
import { renderDiagramDot } from "./render-dot";
import { renderPlanningDot } from "./render-planning-dot";
import { renderDiagramSvg } from "./render-svg";
import type { Idef0Model } from "./types";
import { dumpLayerYaml } from "./yaml";

export function layerBaseName(node: string): string {
  return node.toLowerCase();
}

export function layerInterfaceMarkdown(model: Idef0Model, node: string): string {
  const diagram = model.diagrams[node];
  const parentName =
    node === "A-0"
      ? model.systemName
      : diagram?.title || model.systemName;
  const { links, issues } = analyzeCurrent(model, node);
  const activities = diagram?.activities ?? [];
  const nid = (index: number) =>
    node === "A-0" ? "A0" : activities[index]?.id ?? `${node}${index + 1}`;
  const lines = [
    `# ${node} ${parentName}`,
    "",
    "| 來源 | 介面 | 型別 | 接收端 | 類別 |",
    "|---|---|---|---|---|",
  ];
  for (const link of links) {
    const source = link.s == null ? "外部" : nid(link.s);
    const target = link.d == null ? "外部" : nid(link.d);
    const kind = ICOM_KEYS[link.t];
    lines.push(
      `| ${[source, link.v.name, link.v.type, target, ICOM_AUDIT_LABEL[kind]]
        .map((value) => String(value ?? "").replaceAll("|", "&#124;"))
        .join(" | ")} |`
    );
  }
  lines.push("", "## 檢核", ...issues.map((issue) => `- ${issue.msg}`));
  return lines.join("\n");
}

export function currentLayerFiles(
  model: Idef0Model,
  node: string
): [string, string][] {
  const base = layerBaseName(node);
  const svg = renderDiagramSvg(model, node);
  const report = layerInterfaceMarkdown(model, node).split("\n");
  report.splice(2, 0, `![${node} 功能模型](./imgs/${base}.svg)`, "");
  return [
    [`${base}.md`, `${report.join("\n")}\n`],
    [`imgs/${base}.svg`, svg],
  ];
}

export function layerDot(model: Idef0Model, node: string): string {
  return renderDiagramDot(model, node);
}

export function layerGraphviz(model: Idef0Model, node: string): string {
  return renderPlanningDot(model, node);
}

export function layerYaml(model: Idef0Model, node: string): string {
  return dumpLayerYaml(model, node);
}

export function usedItemNames(model: Idef0Model, node: string): Set<string> {
  model = withResolvedIcom(model);
  const diagram = model.diagrams[node];
  return new Set(
    (diagram?.activities ?? []).flatMap((activity) =>
      [...activity.inputs, ...activity.controls, ...activity.outputs, ...activity.mechanisms]
        .map(itemKey)
        .filter(Boolean)
    )
  );
}
