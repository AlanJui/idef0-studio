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

export type InterfaceFlowRow = {
  source: string;
  name: string;
  type: string;
  target: string;
  kind: string;
};

export type InterfaceActivityRow = {
  id: string;
  name: string;
  inputs: string[];
  controls: string[];
  outputs: string[];
  mechanisms: string[];
};

export type LayerInterfaceView = {
  title: string;
  activities: InterfaceActivityRow[];
  flows: InterfaceFlowRow[];
  mechanisms: string[];
  issues: string[];
};

function itemText(item: { name: string; type: string }): string {
  const name = item.name.trim();
  const type = item.type.trim();
  if (name && type) return `${name} (${type})`;
  return name || type;
}

export function layerInterfaceView(model: Idef0Model, node: string): LayerInterfaceView {
  const resolved = withResolvedIcom(model);
  const diagram = resolved.diagrams[node];
  const parentName =
    node === "A-0"
      ? resolved.systemName
      : diagram?.title || resolved.systemName;
  const { links, issues } = analyzeCurrent(model, node);
  const activities = diagram?.activities ?? [];
  const nid = (index: number) =>
    node === "A-0" ? "A0" : activities[index]?.id ?? `${node}${index + 1}`;
  const mechanisms = [
    ...new Set(
      activities.flatMap((activity) =>
        activity.mechanisms.map((item) => itemText(item)).filter(Boolean),
      ),
    ),
  ];
  return {
    title: `${node} ${parentName}`,
    activities: activities.map((activity) => ({
      id: node === "A-0" ? "A0" : activity.id,
      name: activity.name,
      inputs: activity.inputs.map(itemText).filter(Boolean),
      controls: activity.controls.map(itemText).filter(Boolean),
      outputs: activity.outputs.map(itemText).filter(Boolean),
      mechanisms: activity.mechanisms.map(itemText).filter(Boolean),
    })),
    flows: links.map((link) => ({
      source: link.s == null ? "外部" : nid(link.s),
      name: link.v.name,
      type: link.v.type,
      target: link.d == null ? "外部" : nid(link.d),
      kind: ICOM_AUDIT_LABEL[ICOM_KEYS[link.t]!],
    })),
    mechanisms,
    issues: issues.map((issue) => issue.msg),
  };
}

export function layerInterfaceMarkdown(model: Idef0Model, node: string): string {
  const view = layerInterfaceView(model, node);
  const lines = [
    `# ${view.title}`,
    "",
    "| 來源 | 介面 | 型別 | 接收端 | 類別 |",
    "|---|---|---|---|---|",
  ];
  for (const row of view.flows) {
    lines.push(
      `| ${[row.source, row.name, row.type, row.target, row.kind]
        .map((value) => String(value ?? "").replaceAll("|", "&#124;"))
        .join(" | ")} |`
    );
  }
  lines.push("", "## 檢核", ...view.issues.map((issue) => `- ${issue}`));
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
