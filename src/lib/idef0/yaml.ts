import { parse as parseYaml } from "yaml";
import {
  activityIdFor,
  cloneActivity,
  createBlankModel,
  emptyActivity,
  normalizeItems,
} from "./model";
import type { Activity, Diagram, IcomItem, Idef0Model } from "./types";

type RawItem = { name?: unknown; type?: unknown } | string;

type RawActivity = {
  id?: unknown;
  name?: unknown;
  description?: unknown;
  inputs?: RawItem[];
  outputs?: RawItem[];
  controls?: RawItem[];
  mechanisms?: RawItem[];
};

function asItems(raw: RawItem[] | undefined): IcomItem[] {
  if (!Array.isArray(raw)) return [];
  return normalizeItems(
    raw.map((item) => {
      if (typeof item === "string") return { name: item, type: "" };
      return {
        name: String(item?.name ?? ""),
        type: String(item?.type ?? ""),
      };
    })
  );
}

function asActivity(
  raw: RawActivity,
  id: string,
  number: number
): Activity {
  return {
    id,
    number,
    name: String(raw.name ?? "").trim(),
    description: String(raw.description ?? "").trim(),
    inputs: asItems(raw.inputs),
    controls: asItems(raw.controls),
    outputs: asItems(raw.outputs),
    mechanisms: asItems(raw.mechanisms),
  };
}

function looksLikeA0(data: Record<string, unknown>): boolean {
  return Array.isArray(data.process) || Array.isArray(data.processes);
}

function looksLikeCombined(data: Record<string, unknown>): boolean {
  return Boolean(data.diagrams && typeof data.diagrams === "object");
}

function looksLikeAMinus0(data: Record<string, unknown>): boolean {
  return (
    typeof data.name === "string" &&
    (Array.isArray(data.inputs) ||
      Array.isArray(data.outputs) ||
      Array.isArray(data.mechanisms) ||
      Array.isArray(data.controls))
  );
}

export function parseYamlDocument(text: string): Record<string, unknown> {
  const data = parseYaml(text);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("YAML 內容必須是物件。");
  }
  return data as Record<string, unknown>;
}

export function parseAMinus0Yaml(text: string): {
  systemName: string;
  description: string;
  activity: Activity;
} {
  const data = parseYamlDocument(text);
  if (!looksLikeAMinus0(data) && !data.A_minus_0) {
    throw new Error("這份 YAML 不像 A-0 黑箱定義。");
  }
  const source = (data.A_minus_0 as RawActivity | undefined) ?? (data as RawActivity);
  const systemName = String(
    data.system_name ?? data.systemName ?? data.name ?? source.name ?? "未命名系統"
  ).trim();
  const activity = asActivity(
    {
      ...source,
      name: source.name ?? systemName,
      description: source.description ?? data.description,
    },
    "A0",
    0
  );
  return {
    systemName,
    description: String(data.description ?? activity.description ?? "").trim(),
    activity,
  };
}

export function parseDecompositionYaml(
  text: string,
  diagramNode = "A0"
): Diagram {
  const data = parseYamlDocument(text);
  const processes = (data.process ?? data.processes ?? data.A0_processes) as
    | RawActivity[]
    | undefined;
  if (!Array.isArray(processes) || processes.length === 0) {
    throw new Error("這份 YAML 沒有 process 子功能清單。");
  }
  const node = String(data.node ?? diagramNode);
  const title = String(data.diagram ?? data.title ?? data.name ?? node);
  const activities = processes.map((raw, index) => {
    const number = Number(raw.id ?? index + 1) || index + 1;
    return asActivity(raw, activityIdFor(node, number), number);
  });
  activities.sort((a, b) => a.number - b.number);
  return { node, title, activities };
}

export function parseCombinedModel(text: string): Idef0Model {
  const data = parseYamlDocument(text);
  if (!looksLikeCombined(data)) {
    throw new Error("這份 YAML 不是完整 IDEF0 模型。");
  }
  const diagramsRaw = data.diagrams as Record<string, Record<string, unknown>>;
  const diagrams: Record<string, Diagram> = {};
  for (const [node, raw] of Object.entries(diagramsRaw)) {
    const activitiesRaw = (raw.activities ?? raw.process ?? []) as RawActivity[];
    diagrams[node] = {
      node,
      title: String(raw.title ?? node),
      activities: activitiesRaw.map((item, index) => {
        const number = Number(item.id ?? (node === "A-0" ? 0 : index + 1));
        const id =
          node === "A-0" ? "A0" : activityIdFor(node, number || index + 1);
        return asActivity(item, id, node === "A-0" ? 0 : number || index + 1);
      }),
    };
  }
  if (!diagrams["A-0"]) {
    throw new Error("完整模型缺少 A-0 黑箱。");
  }
  return {
    systemName: String(data.systemName ?? data.system_name ?? diagrams["A-0"].title),
    description: String(data.description ?? ""),
    diagrams,
  };
}

export function parseImportedYaml(
  files: { name: string; text: string }[]
): Idef0Model {
  if (files.length === 0) throw new Error("沒有可匯入的 YAML。");
  const model = createBlankModel();
  let sawContext = false;
  let sawChild = false;

  for (const file of files) {
    const data = parseYamlDocument(file.text);
    if (looksLikeCombined(data)) {
      return parseCombinedModel(file.text);
    }
    if (looksLikeA0(data)) {
      const nodeGuess = /a-?0/i.test(file.name)
        ? "A0"
        : file.name.replace(/\.ya?ml$/i, "").toUpperCase().startsWith("A")
          ? file.name.replace(/\.ya?ml$/i, "").toUpperCase()
          : "A0";
      const node = nodeGuess === "A-0" ? "A0" : nodeGuess === "A0" ? "A0" : nodeGuess;
      const diagram = parseDecompositionYaml(file.text, node === "A0" ? "A0" : node);
      model.diagrams[diagram.node] = diagram;
      if (!sawContext) {
        model.systemName = diagram.title || model.systemName;
      }
      sawChild = true;
      continue;
    }
    if (looksLikeAMinus0(data) || data.A_minus_0) {
      const parsed = parseAMinus0Yaml(file.text);
      model.systemName = parsed.systemName;
      model.description = parsed.description;
      model.diagrams["A-0"] = {
        node: "A-0",
        title: parsed.activity.name || parsed.systemName,
        activities: [parsed.activity],
      };
      sawContext = true;
      continue;
    }
    throw new Error(`無法辨識 ${file.name} 的 YAML 結構。`);
  }

  if (!sawContext && sawChild) {
    const a0 = model.diagrams.A0;
    const context = emptyActivity("A0", 0, model.systemName);
    model.diagrams["A-0"] = {
      node: "A-0",
      title: model.systemName,
      activities: [context],
    };
    if (a0) model.diagrams["A-0"].title = a0.title;
  }

  return model;
}

function dumpItems(items: IcomItem[], indent: string): string {
  if (items.length === 0) return "[]";
  const lines = ["["];
  for (const item of items) {
    lines.push(
      `${indent}  { name: ${yamlScalar(item.name)}, type: ${yamlScalar(item.type)} },`
    );
  }
  lines.push(`${indent}]`);
  return lines.join("\n");
}

function yamlScalar(value: string): string {
  if (!value) return '""';
  if (/[:#\[\]{},&*?]|^\s|\s$/.test(value)) {
    return JSON.stringify(value);
  }
  return value;
}

export function dumpAMinus0Yaml(model: Idef0Model): string {
  const activity = model.diagrams["A-0"]?.activities[0];
  if (!activity) throw new Error("模型缺少 A-0。");
  return [
    `name: ${yamlScalar(model.systemName || activity.name)}`,
    `description: ${yamlScalar(model.description || activity.description)}`,
    `inputs: ${dumpItems(activity.inputs, "")}`,
    `outputs: ${dumpItems(activity.outputs, "")}`,
    `controls: ${dumpItems(activity.controls, "")}`,
    `mechanisms: ${dumpItems(activity.mechanisms, "")}`,
    "",
  ].join("\n");
}

export function dumpDecompositionYaml(model: Idef0Model, node: string): string {
  const diagram = model.diagrams[node];
  if (!diagram) throw new Error(`模型缺少 ${node}。`);
  const lines = [`diagram: ${yamlScalar(diagram.title || model.systemName)}`, "process:"];
  for (const activity of diagram.activities) {
    lines.push(`  - id: ${activity.number}`);
    lines.push(`    name: ${yamlScalar(activity.name)}`);
    lines.push(`    description: ${yamlScalar(activity.description)}`);
    lines.push(`    inputs: ${indentDump(activity.inputs, 4)}`);
    lines.push(`    outputs: ${indentDump(activity.outputs, 4)}`);
    lines.push(`    controls: ${indentDump(activity.controls, 4)}`);
    lines.push(`    mechanisms: ${indentDump(activity.mechanisms, 4)}`);
  }
  lines.push("");
  return lines.join("\n");
}

function indentDump(items: IcomItem[], indentSize: number): string {
  const pad = " ".repeat(indentSize);
  if (items.length === 0) return "[]";
  const lines = ["["];
  for (const item of items) {
    lines.push(
      `${pad}  { name: ${yamlScalar(item.name)}, type: ${yamlScalar(item.type)} },`
    );
  }
  lines.push(`${pad}]`);
  return lines.join("\n");
}

export function dumpCombinedYaml(model: Idef0Model): string {
  const lines = [
    `systemName: ${yamlScalar(model.systemName)}`,
    `description: ${yamlScalar(model.description)}`,
    "diagrams:",
  ];
  const nodes = Object.keys(model.diagrams);
  for (const node of nodes) {
    const diagram = model.diagrams[node];
    lines.push(`  ${JSON.stringify(node)}:`);
    lines.push(`    title: ${yamlScalar(diagram.title)}`);
    lines.push("    activities:");
    for (const activity of diagram.activities) {
      const cloned = cloneActivity(activity);
      lines.push(`      - id: ${cloned.number}`);
      lines.push(`        name: ${yamlScalar(cloned.name)}`);
      lines.push(`        description: ${yamlScalar(cloned.description)}`);
      lines.push(`        inputs: ${indentDump(cloned.inputs, 8)}`);
      lines.push(`        outputs: ${indentDump(cloned.outputs, 8)}`);
      lines.push(`        controls: ${indentDump(cloned.controls, 8)}`);
      lines.push(`        mechanisms: ${indentDump(cloned.mechanisms, 8)}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}
