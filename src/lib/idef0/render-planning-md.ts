import {
  childDiagramNode,
  contextActivity,
  itemKey,
  itemLabel,
  listDiagramNodes,
  parentActivityId,
  parentDiagramNode,
} from "./model";
import type { Activity, IcomItem, IcomKind, Idef0Model } from "./types";
import { ICOM_ORDER } from "./types";
import { renderPlanningDot } from "./render-planning-dot";
import { withResolvedIcom } from "./icom-ref";
import { deriveBoundary, verifyModel } from "./verify";

export const PLANNING_DOCUMENT_FILENAME = "系統企劃書.md";

const ICOM_KIND_LABEL: Record<IcomKind, string> = {
  input: "輸入",
  control: "控制",
  output: "輸出",
  mechanism: "機制",
};

function textOrMissing(value: string | undefined, missing: string): string {
  const trimmed = value?.trim() ?? "";
  return trimmed || missing;
}

function activityName(activity: Activity | undefined): string {
  return textOrMissing(activity?.name, "未命名");
}

function itemsOf(activity: Activity, kind: IcomKind): IcomItem[] {
  if (kind === "input") return activity.inputs;
  if (kind === "control") return activity.controls;
  if (kind === "output") return activity.outputs;
  return activity.mechanisms;
}

function formatItems(items: IcomItem[]): string {
  const labels = items.map((item) => itemLabel(item)).filter(Boolean);
  return labels.length > 0 ? labels.join("、") : "尚未列出";
}

function icomLines(activity: Activity, indent = ""): string[] {
  return ICOM_ORDER.map(
    (kind) => `${indent}- ${ICOM_KIND_LABEL[kind]}：${formatItems(itemsOf(activity, kind))}`
  );
}

function purposeText(model: Idef0Model, context: Activity | undefined): string {
  return (
    model.description.trim() ||
    context?.description.trim() ||
    ""
  );
}

function collectGaps(model: Idef0Model): string[] {
  const gaps: string[] = [];
  const context = contextActivity(model);

  if (!context) {
    gaps.push("模型缺少 A-0 黑箱，無法確認系統邊界。");
    return gaps;
  }

  if (!model.systemName.trim() && !context.name.trim()) {
    gaps.push("尚未填寫系統名稱。");
  }
  if (!purposeText(model, context)) {
    gaps.push("尚未填寫系統目的或說明。");
  }

  for (const kind of ICOM_ORDER) {
    if (itemsOf(context, kind).every((item) => !itemLabel(item))) {
      gaps.push(`A-0 尚未列出${ICOM_KIND_LABEL[kind]}。`);
    }
  }

  const childNodes = listDiagramNodes(model).filter((node) => node !== "A-0");
  if (childNodes.length === 0) {
    gaps.push("尚未將系統分解為子功能。");
  }

  for (const node of listDiagramNodes(model)) {
    const diagram = model.diagrams[node];
    if (!diagram) continue;
    for (const activity of diagram.activities) {
      if (!activity.name.trim()) {
        gaps.push(`${activity.id} 尚未命名。`);
      }
      if (node !== "A-0" && !activity.description.trim()) {
        gaps.push(`${activity.id} 尚未填寫說明。`);
      }
    }
  }

  return gaps;
}

function internalFlows(activities: Activity[]): string[] {
  const producers = new Map<string, string[]>();
  for (const activity of activities) {
    for (const output of activity.outputs) {
      const key = itemKey(output);
      if (!key) continue;
      const list = producers.get(key) ?? [];
      list.push(activity.id);
      producers.set(key, list);
    }
  }

  const flows: string[] = [];
  const seen = new Set<string>();
  for (const activity of activities) {
    for (const item of [...activity.inputs, ...activity.controls]) {
      const key = itemKey(item);
      if (!key) continue;
      const from = producers.get(key);
      if (!from) continue;
      for (const sourceId of from) {
        if (sourceId === activity.id) continue;
        const line = `${sourceId} → ${activity.id}：${itemLabel(item) || key}`;
        if (seen.has(line)) continue;
        seen.add(line);
        flows.push(line);
      }
    }
  }
  return flows;
}

function decompositionTree(model: Idef0Model): string[] {
  const lines: string[] = [];
  const context = contextActivity(model);
  lines.push(`- A-0 ${activityName(context)}`);

  function walk(parentId: string, indent: string) {
    const childNode = childDiagramNode(parentId);
    const diagram = model.diagrams[childNode];
    if (!diagram) return;
    lines.push(
      `${indent}- ${childNode} ${textOrMissing(diagram.title, childNode)}`
    );
    for (const activity of diagram.activities) {
      lines.push(`${indent}  - ${activity.id} ${activityName(activity)}`);
      walk(activity.id, `${indent}    `);
    }
  }

  if (context) walk(context.id, "  ");
  return lines;
}

function diagramHeading(node: string, title: string | undefined): string {
  if (node === "A-0") return "A-0：系統頂層概觀";
  if (node === "A0") return "A0：系統第 1 階層功能架構";
  return `${node}：${textOrMissing(title, node)}`;
}

function graphvizAppendix(model: Idef0Model): string[] {
  const lines: string[] = ["## 附錄", ""];
  const nodes = listDiagramNodes(model);
  if (nodes.length === 0) {
    lines.push("目前模型沒有可繪製的圖。");
    lines.push("");
    return lines;
  }

  lines.push("以下 IDEF0 塑模圖，由 Graphviz 繪製而成。");
  lines.push("");

  for (const node of nodes) {
    const diagram = model.diagrams[node];
    lines.push(`### ${diagramHeading(node, diagram?.title)}`);
    lines.push("");
    if (!diagram) {
      lines.push(`圖 ${node} 不在目前模型中，無法以 Graphviz 表示。`);
      lines.push("");
      continue;
    }
    if (diagram.activities.length === 0) {
      lines.push(`圖 ${node} 沒有活動，無法以 Graphviz 表示。`);
      lines.push("");
      continue;
    }
    const dot = renderPlanningDot(model, node).trimEnd();
    if (!dot) {
      lines.push(`圖 ${node} 無法以 Graphviz 表示。`);
      lines.push("");
      continue;
    }
    lines.push("```dot");
    lines.push(dot);
    lines.push("```");
    lines.push("");
  }

  return lines;
}

export function renderPlanningDocument(model: Idef0Model): string {
  model = withResolvedIcom(model);
  const context = contextActivity(model);
  const purpose = purposeText(model, context);
  const gaps = collectGaps(model);
  const issues = verifyModel(model);
  const openIssues = issues.filter((issue) => issue.severity !== "ok");
  const nodes = listDiagramNodes(model);
  const lines: string[] = [];

  const systemName = textOrMissing(
    model.systemName || context?.name,
    "未命名系統"
  );

  lines.push(`# ${systemName} 系統企劃書`);
  lines.push("");
  lines.push(
    "本文件由 IDEF0 Studio 依目前模型產生。內容只採用模型已記載的名稱、說明、分解與 ICOM；未記載的項目會標示為尚未填寫。"
  );
  lines.push("");

  lines.push("## 1. 目的");
  lines.push("");
  lines.push(`- 系統名稱：${systemName}`);
  if (purpose) {
    lines.push(`- 系統目的：${purpose}`);
  } else {
    lines.push("- 系統目的：模型尚未記載系統目的說明。");
  }
  const proposal = model.proposal ?? {};
  const planLabels: [keyof NonNullable<Idef0Model["proposal"]>, string][] = [
    ["version", "文件版本"],
    ["owner", "撰寫人或負責單位"],
    ["audience", "使用對象與需求"],
    ["benefit", "預期效益"],
    ["scope", "範圍限制"],
  ];
  for (const [key, label] of planLabels) {
    const value = proposal[key]?.trim();
    if (value) lines.push(`- ${label}：${value}`);
  }
  lines.push("");

  lines.push("## 2. 系統邊界");
  lines.push("");
  if (!context) {
    lines.push("模型缺少 A-0 黑箱，無法列出系統邊界。");
    lines.push("");
  } else {
    lines.push(`A-0 將「${activityName(context)}」視為單一黑箱。`);
    lines.push("");
    lines.push(`- 黑箱名稱：${activityName(context)}`);
    lines.push(
      `- 黑箱說明：${textOrMissing(context.description, "尚未填寫")}`
    );
    lines.push(...icomLines(context));
    if (context.note?.trim() || model.note?.trim()) {
      lines.push(`- 系統附註：${(model.note || context.note || "").trim()}`);
    }
    lines.push("");
    lines.push(
      "邊界項目即系統對外的輸入、控制、輸出與機制。下層若出現上層未列的邊界項目，會在後續章節列出。"
    );
    lines.push("");
  }

  lines.push("## 3. 作業分解");
  lines.push("");
  if (nodes.filter((node) => node !== "A-0").length === 0) {
    lines.push("目前尚未分解子功能。模型只有 A-0 黑箱。");
    lines.push("");
  } else {
    lines.push("分解樹：");
    lines.push("");
    lines.push(...decompositionTree(model));
    lines.push("");

    for (const node of nodes) {
      const diagram = model.diagrams[node];
      if (!diagram) continue;
      const heading =
        node === "A-0"
          ? "A-0 黑箱"
          : `${node} ${textOrMissing(diagram.title, node)}`;
      lines.push(`### ${heading}`);
      lines.push("");
      for (const activity of diagram.activities) {
        lines.push(`#### ${activity.id} ${activityName(activity)}`);
        lines.push("");
        lines.push(
          `- 說明：${textOrMissing(activity.description, "尚未填寫")}`
        );
        if (activity.note?.trim()) {
          lines.push(`- 附註：${activity.note.trim()}`);
        }
        lines.push(...icomLines(activity));
        const childNode = childDiagramNode(activity.id);
        if (node !== "A-0" && model.diagrams[childNode]) {
          lines.push(`- 下一層分解：${childNode}`);
        } else if (node !== "A-0") {
          lines.push("- 下一層分解：尚未分解");
        }
        lines.push("");
      }

      if (node !== "A-0") {
        const flows = internalFlows(diagram.activities);
        lines.push("內部資料流（依子功能輸入、控制與輸出對應）：");
        lines.push("");
        if (flows.length === 0) {
          lines.push("- 模型尚未記載子功能之間的內部資料流。");
        } else {
          for (const flow of flows) lines.push(`- ${flow}`);
        }
        lines.push("");
      }
    }
  }

  lines.push("## 4. ICOM 摘要");
  lines.push("");
  if (!context) {
    lines.push("缺少 A-0 黑箱，無法彙整系統層 ICOM。");
    lines.push("");
  } else {
    lines.push("### 系統邊界 ICOM");
    lines.push("");
    lines.push(...icomLines(context));
    lines.push("");
  }

  const childNodes = nodes.filter((node) => node !== "A-0");
  if (childNodes.length === 0) {
    lines.push("尚未分解，因此沒有子功能層的 ICOM 可彙整。");
    lines.push("");
  } else {
    lines.push("### 各活動 ICOM");
    lines.push("");
    for (const node of childNodes) {
      const diagram = model.diagrams[node];
      if (!diagram) continue;
      for (const activity of diagram.activities) {
        lines.push(`- ${activity.id} ${activityName(activity)}`);
        lines.push(...icomLines(activity, "  "));
      }
    }
    lines.push("");
  }

  lines.push("## 5. 上下層邊界說明");
  lines.push("");
  if (childNodes.length === 0) {
    lines.push("尚未分解，因此沒有上下層 ICOM 邊界可核對。");
    lines.push("");
  } else {
    for (const node of childNodes) {
      const parentNode = parentDiagramNode(node);
      const parentId = parentActivityId(node);
      const parent =
        parentNode && parentId
          ? model.diagrams[parentNode]?.activities.find(
              (activity) => activity.id === parentId
            )
          : undefined;
      const children = model.diagrams[node]?.activities ?? [];
      lines.push(`### ${parentNode ?? "上層"} 與 ${node}`);
      lines.push("");
      if (!parent) {
        lines.push(`找不到對應的上層活動 ${parentId ?? "（未知）"}。`);
        lines.push("");
        continue;
      }
      const derived = deriveBoundary(children);
      lines.push(`上層活動：${parent.id} ${activityName(parent)}`);
      lines.push("");
      lines.push("上層記載的邊界：");
      lines.push("");
      lines.push(...icomLines(parent));
      lines.push("");
      lines.push("依下層活動推得的邊界：");
      lines.push("");
      lines.push(`- 輸入：${formatItems(derived.inputs)}`);
      lines.push(`- 控制：${formatItems(derived.controls)}`);
      lines.push(`- 輸出：${formatItems(derived.outputs)}`);
      lines.push(`- 機制：${formatItems(derived.mechanisms)}`);
      lines.push("");
    }
  }

  lines.push("## 6. 待釐清的邊界問題");
  lines.push("");
  if (openIssues.length === 0) {
    lines.push("目前未發現待釐清的上下層邊界問題。");
  } else {
    for (const issue of openIssues) {
      const mark = issue.severity === "error" ? "錯誤" : "提醒";
      lines.push(`- （${mark}）${issue.message}`);
    }
  }
  lines.push("");

  const executionLabels: [keyof NonNullable<Idef0Model["proposal"]>, string][] = [
    ["schedule", "執行階段與時程"],
    ["resources", "人力與預算"],
    ["acceptance", "驗收條件"],
  ];
  const execution = executionLabels.filter(([key]) => proposal[key]?.trim());
  if (execution.length) {
    lines.push("## 執行與驗收");
    lines.push("");
    for (const [key, label] of execution) {
      lines.push(`- ${label}：${proposal[key]?.trim()}`);
    }
    lines.push("");
  }

  lines.push("## 7. 模型完整度");
  lines.push("");
  if (gaps.length === 0) {
    lines.push("目前模型已記載系統目的、A-0 邊界與作業分解。未列出的 ICOM 欄位維持「尚未列出」。");
  } else {
    lines.push("下列項目在目前模型中尚未記載，企劃書僅能依既有內容撰寫：");
    lines.push("");
    for (const gap of gaps) lines.push(`- ${gap}`);
  }
  lines.push("");
  lines.push(...graphvizAppendix(model));

  return lines.join("\n");
}
