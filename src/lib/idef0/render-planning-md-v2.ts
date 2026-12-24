import { analyzeCurrent } from "./analyze";
import { withResolvedIcom } from "./icom-ref";
import { layerBaseName } from "./layer-export";
import {
  childDiagramNode,
  contextActivity,
  parentActivityId,
  parentDiagramNode,
} from "./model";
import { renderPlanningTemplate2Svg } from "./render-planning-template2-svg";
import type { Activity, IcomItem, Idef0Model, ProposalMeta } from "./types";

export const PLANNING_TEMPLATE2_FILENAME = "系統企劃書.md";
export const PLANNING_TEMPLATE2_ZIP = "系統企劃書.zip";

const K = ["inputs", "controls", "outputs", "mechanisms"] as const;
const L = ["I 輸入", "C 控制", "O 輸出", "M 機制"];
const PLAN_LABELS: Record<keyof ProposalMeta, string> = {
  owner: "撰寫人或負責單位",
  version: "文件版本",
  audience: "使用對象與需求",
  benefit: "預期效益",
  scope: "範圍限制",
  schedule: "執行階段與時程",
  resources: "人力與預算",
  acceptance: "驗收條件",
};

type Graph = {
  label: string;
  parent: Activity;
  activities: Activity[];
  edges: ReturnType<typeof analyzeCurrent>["links"];
};

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function clean(value: string | undefined): string {
  return esc(value ?? "")
    .replace(/[\\`*_[\]~|]/g, (match) => `\\${match}`)
    .replace(/\r?\n/g, "<br>");
}

function names(items: IcomItem[]): string {
  return items.map((item) => item.name).join("、");
}

function types(items: IcomItem[]): string {
  return (
    items
      .map((item) => clean(item.name) + (item.type ? `（${clean(item.type)}）` : ""))
      .join("、") || "—"
  );
}

function same(a: IcomItem, b: IcomItem): boolean {
  return a.name.normalize() === b.name.normalize();
}

function stampOf(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function childActivities(model: Idef0Model, activity: Activity): Activity[] {
  return model.diagrams[childDiagramNode(activity.id)]?.activities ?? [];
}

function collectGraphs(model: Idef0Model): {
  graphs: Graph[];
  pics: [string, string][];
  tasks: [string, Activity][];
  warnings: [string, string][];
} {
  const graphs: Graph[] = [];
  const pics: [string, string][] = [];
  const tasks: [string, Activity][] = [];
  const warnings: [string, string][] = [];
  const context = contextActivity(model);
  if (!context) return { graphs, pics, tasks, warnings };
  const root = context;

  function collect(node: string, black: boolean) {
    const diagram = model.diagrams[node];
    const parentNode = parentDiagramNode(node);
    const parentId = parentActivityId(node);
    const parent =
      node === "A-0"
        ? root
        : parentNode && parentId
          ? model.diagrams[parentNode]?.activities.find((activity) => activity.id === parentId)
          : undefined;
    if (!diagram || !parent) return;
    const activities = black ? [root] : diagram.activities;
    const { links, issues } = analyzeCurrent(model, node);
    pics.push([`imgs/${layerBaseName(node)}.svg`, renderPlanningTemplate2Svg(model, node)]);
    graphs.push({ label: node, parent, activities, edges: links });
    for (const issue of issues) warnings.push([node, issue.msg]);
    if (!black) {
      activities.forEach((child) => {
        tasks.push([child.id, child]);
        if (childActivities(model, child).length) {
          collect(childDiagramNode(child.id), false);
        }
      });
    }
  }

  collect("A-0", true);
  if (model.diagrams.A0?.activities.length) collect("A0", false);
  return { graphs, pics, tasks, warnings };
}

export function renderPlanningTemplate2(
  model: Idef0Model,
  options?: { date?: Date; proposal?: ProposalMeta }
): string {
  model = withResolvedIcom(model);
  const meta = options?.proposal ?? model.proposal ?? {};
  const context = contextActivity(model);
  const { graphs, tasks, warnings } = collectGraphs(model);
  const md: string[] = [];

  function out(...lines: string[]) {
    md.push(...lines, "");
  }

  function table(head: string[], rows: string[][]) {
    const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
    out(line(head), line(head.map(() => "---")), ...rows.map(line));
  }

  function diagram(label: string) {
    out(
      `![${label} ${label === "A-0" ? "系統黑箱" : "功能分解圖"}](./imgs/${layerBaseName(label)}.svg)`
    );
  }

  const systemName = context?.name || model.systemName;
  out(`# 《${clean(systemName)}》系統企劃書`);
  out(
    [
      `編製日期　${stampOf(options?.date ?? new Date())}`,
      ...(["version", "owner"] as const)
        .filter((key) => meta[key])
        .map((key) => `${PLAN_LABELS[key]}　${clean(meta[key])}`),
    ].join("　／　")
  );

  out("## 1. 企劃摘要");
  const description = model.description || context?.description || "";
  if (description) out(clean(description));
  if (context?.inputs.length && context.outputs.length) {
    out(
      `系統接收「${clean(names(context.inputs))}」，交付「${clean(names(context.outputs))}」。`
    );
  }
  const firstLayer = model.diagrams.A0?.activities ?? [];
  if (firstLayer.length) {
    out(
      `第一層包含 ${firstLayer.length} 項作業。全案共 ${tasks.length} 項子功能，其中 ${
        tasks.filter(([, activity]) => childActivities(model, activity).length === 0).length
      } 項尚未再分解。`
    );
  } else {
    out("目前已建立系統黑箱，尚未分解作業。");
  }
  for (const key of ["audience", "benefit", "scope"] as const) {
    if (meta[key]) out(`**${PLAN_LABELS[key]}**　${clean(meta[key])}`);
  }

  out("## 2. 系統邊界");
  diagram("A-0");
  if (context) {
    table(
      ["編號", "類別", "名稱", "型別"],
      [0, 2, 1, 3].flatMap((kindIndex) => {
        const items = context[K[kindIndex]];
        return items.length
          ? items.map((item, index) => [
              `${"ICOM"[kindIndex]}${index + 1}`,
              L[kindIndex].slice(2),
              clean(item.name),
              clean(item.type) || "—",
            ])
          : [["—", L[kindIndex].slice(2), "未列出", "—"]];
      })
    );
    if (context.note || model.note) {
      out(`**系統附註**　${clean(model.note || context.note)}`);
    }
  }

  out("## 3. 功能架構與資訊流");
  if (!tasks.length) out("尚無子圖。");
  for (const graph of graphs.slice(1)) {
    out(`### ${graph.label}　${clean(graph.parent.name)}`);
    diagram(graph.label);
    table(
      ["編號", "作業", "處理說明"],
      graph.activities.map((activity) => [
        activity.id,
        clean(activity.name),
        clean(activity.description) || "—",
      ])
    );
    const routes = graph.edges.filter((edge) => edge.s != null && edge.d != null);
    if (routes.length) {
      out("**作業間的資訊流**");
      table(
        ["來源", "資訊", "型別", "接收作業", "用途"],
        routes.map((edge) => [
          graph.activities[edge.s ?? 0]?.id ?? "",
          clean(edge.v.name),
          clean(edge.v.type) || "—",
          graph.activities[edge.d ?? 0]?.id ?? "",
          L[edge.t].slice(2),
        ])
      );
    } else {
      out("本層未定義作業間的資訊流。");
    }
    for (const activity of graph.activities) {
      out(`#### ${activity.id}　${clean(activity.name)}`);
      out(
        ...[0, 2, 1, 3].map(
          (kindIndex) =>
            `- **${L[kindIndex].slice(2)}**　${types(activity[K[kindIndex]])}`
        )
      );
      if (activity.note) out(`**附註**　${clean(activity.note)}`);
    }
  }

  out("## 4. 執行與驗收");
  for (const key of ["schedule", "resources"] as const) {
    out(`**${PLAN_LABELS[key]}**　${meta[key] ? clean(meta[key]) : "待確認"}`);
  }
  if (meta.acceptance) out(`**驗收條件**　${clean(meta.acceptance)}`);
  if (context?.outputs.length) {
    out("**依模型擬定的交付檢查清單**");
    out(
      ...context.outputs.map((item, index) => {
        const providers = firstLayer.flatMap((activity, activityIndex) =>
          activity.outputs.some((output) => same(output, item))
            ? [`A${activityIndex + 1}`]
            : []
        );
        return `- [ ] O${index + 1}　確認${
          providers.length ? providers.join("、") : "系統"
        }能產出「${clean(item.name)}」${
          item.type ? `，並核對交付格式為 ${clean(item.type)}` : ""
        }。`;
      })
    );
  } else {
    out("尚未定義系統輸出，請先確認交付項目。");
  }

  out("## 5. 邊界檢核與待辦事項");
  if (warnings.length) {
    out(...warnings.map(([label, message]) => `- [ ] ${label}　${clean(message)}`));
  } else {
    out("目前的模型檢核未發現介面差異。");
  }

  return `${md.join("\n")}\n`;
}

export function planningTemplate2Files(
  model: Idef0Model,
  options?: { date?: Date; proposal?: ProposalMeta }
): [string, string][] {
  model = withResolvedIcom(model);
  const markdown = renderPlanningTemplate2(model, options);
  const { pics } = collectGraphs(model);
  return [[PLANNING_TEMPLATE2_FILENAME, markdown], ...pics];
}
