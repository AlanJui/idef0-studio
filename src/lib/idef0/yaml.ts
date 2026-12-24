import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import {
  activityIdFor,
  cloneActivity,
  createBlankModel,
  emptyActivity,
  modelToProject,
  normalizeItems,
  projectToModel,
  type ProjectNode,
} from "./model";
import { canonicalizeModel, isFlowCode } from "./icom-ref";
import type {
  Activity,
  Diagram,
  IcomItem,
  Idef0Model,
  ProposalMeta,
} from "./types";

type RawItem = {
  name?: unknown;
  type?: unknown;
  code?: unknown;
  local?: unknown;
  branch?: unknown;
} | string;

type RawActivity = {
  id?: unknown;
  name?: unknown;
  description?: unknown;
  note?: unknown;
  inputs?: RawItem[];
  outputs?: RawItem[];
  controls?: RawItem[];
  mechanisms?: RawItem[];
  process?: RawActivity[];
  proposal?: Record<string, unknown>;
  types?: unknown;
};

const PLAN_KEYS: (keyof ProposalMeta)[] = [
  "owner",
  "version",
  "audience",
  "benefit",
  "scope",
  "schedule",
  "resources",
  "acceptance",
];

function asItems(raw: RawItem[] | undefined): IcomItem[] {
  if (!Array.isArray(raw)) return [];
  return normalizeItems(
    raw.map((item) => {
      if (typeof item === "string") {
        const text = item.trim();
        if (isFlowCode(text)) return { name: "", type: "", code: text };
        return { name: text, type: "" };
      }
      const code = String(item?.code ?? "").trim();
      const branch = String(item?.branch ?? "").trim();
      if (code && !branch) return { name: "", type: "", code };
      const parsed: { name: string; type: string; local?: boolean; branch?: string } = {
        name: String(item?.name ?? ""),
        type: item?.type === undefined || item?.type === null ? "" : String(item.type),
      };
      if (item && typeof item === "object" && "local" in item && item.local) {
        parsed.local = true;
      }
      if (branch) parsed.branch = branch;
      return parsed;
    })
  );
}

function asActivity(raw: RawActivity, id: string, number: number): Activity {
  return {
    id,
    number,
    name: String(raw.name ?? "").trim(),
    description: String(raw.description ?? "").trim(),
    note: String(raw.note ?? "").trim(),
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

function looksLikeProject(data: Record<string, unknown>): boolean {
  return typeof data.name === "string" && Array.isArray(data.process);
}

function assertSafeSource(text: string) {
  if (text.length > 1500000) {
    throw new Error("只接受簡單 YAML，請移除錨點、標籤或特殊鍵名");
  }
  if (/(^|[\s,{[])(&|\*|!|<<:)|__proto__|\bconstructor\s*:|\bprototype\s*:/m.test(text)) {
    throw new Error("只接受簡單 YAML，請移除錨點、標籤或特殊鍵名");
  }
}

export function parseYamlDocument(text: string): Record<string, unknown> {
  assertSafeSource(text);
  const trimmed = text.trim();
  const data = trimmed.startsWith("{") || trimmed.startsWith("[")
    ? JSON.parse(trimmed)
    : parseYaml(text);
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("YAML 內容必須是物件。");
  }
  return data as Record<string, unknown>;
}

function asProposal(raw: Record<string, unknown> | undefined): ProposalMeta | undefined {
  if (!raw) return undefined;
  const proposal: ProposalMeta = {};
  for (const key of PLAN_KEYS) {
    const value = raw[key];
    if (value) proposal[key] = String(value);
  }
  return Object.keys(proposal).length ? proposal : undefined;
}

export function normalizeProjectNode(raw: RawActivity, depth = 0): ProjectNode {
  if (depth > 30 || typeof raw?.name !== "string" || !raw.name.trim()) {
    throw new Error("每個功能都需要 name，深度上限 30");
  }
  const process = (raw.process ?? []).map((child) => normalizeProjectNode(child, depth + 1));
  if (process.length > 7) throw new Error("同層最多 7 個功能");
  const node: ProjectNode = {
    name: raw.name.trim(),
    description: String(raw.description ?? ""),
    note: String(raw.note ?? ""),
    inputs: asItems(raw.inputs),
    controls: asItems(raw.controls),
    outputs: asItems(raw.outputs),
    mechanisms: asItems(raw.mechanisms),
    process,
  };
  if (raw.id !== undefined && raw.id !== null && String(raw.id).trim()) {
    node.id = String(raw.id).trim();
  }
  if (depth === 0) {
    const proposal = asProposal(raw.proposal);
    if (proposal) node.proposal = proposal;
  }
  return node;
}

function asTypes(raw: unknown): NonNullable<ProjectNode["types"]> {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as { id?: unknown; name?: unknown };
    const id = String(item.id ?? "").trim();
    const name = String(item.name ?? "").trim();
    if (!id || !name) return [];
    return [{ id, name }];
  });
}

export function parseProjectTree(text: string): ProjectNode {
  const data = parseYamlDocument(text) as RawActivity;
  const node = normalizeProjectNode(data);
  node.types = asTypes(data.types);
  return node;
}

export function parseAMinus0Yaml(text: string): {
  systemName: string;
  description: string;
  note: string;
  proposal?: ProposalMeta;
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
      note: source.note ?? data.note,
    },
    "A0",
    0
  );
  return {
    systemName,
    description: String(data.description ?? activity.description ?? "").trim(),
    note: String(data.note ?? activity.note ?? "").trim(),
    proposal: asProposal(
      (data.proposal as Record<string, unknown> | undefined) ?? source.proposal
    ),
    activity,
  };
}

export function parseDecompositionYaml(text: string, diagramNode = "A0"): Diagram {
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

export function parseProcessNodes(text: string): ProjectNode[] {
  const data = parseYamlDocument(text);
  const processes = (data.process ?? data.processes) as RawActivity[] | undefined;
  if (!Array.isArray(processes) || processes.length === 0) {
    throw new Error("空的分解圖");
  }
  return processes.map((raw) =>
    normalizeProjectNode({
      ...raw,
      name: String(raw.name ?? "").trim() || "未命名",
    })
  );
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
        const id = node === "A-0" ? "A0" : activityIdFor(node, number || index + 1);
        return asActivity(item, id, node === "A-0" ? 0 : number || index + 1);
      }),
    };
  }
  if (!diagrams["A-0"]) {
    throw new Error("完整模型缺少 A-0 黑箱。");
  }
  return canonicalizeModel({
    systemName: String(data.systemName ?? data.system_name ?? diagrams["A-0"].title),
    description: String(data.description ?? ""),
    note: String(data.note ?? diagrams["A-0"].activities[0]?.note ?? ""),
    proposal: asProposal(data.proposal as Record<string, unknown> | undefined),
    diagrams,
  });
}

export function parseImportedYaml(files: { name: string; text: string }[]): Idef0Model {
  if (files.length === 0) throw new Error("沒有可匯入的 YAML。");
  const parsed = files.map((file) => ({
    file,
    data: parseYamlDocument(file.text),
  }));
  const projects = parsed.filter(({ data }) => looksLikeProject(data));
  const contexts = parsed.filter(
    ({ data }) => !looksLikeProject(data) && (looksLikeAMinus0(data) || data.A_minus_0)
  );
  const children = parsed.filter(
    ({ data }) => looksLikeA0(data) && !looksLikeProject(data) && typeof data.name !== "string"
  );
  const combined = parsed.filter(({ data }) => looksLikeCombined(data));

  if (combined.length === 1 && parsed.length === 1) {
    return parseCombinedModel(combined[0].file.text);
  }
  if (projects.length === 1 && parsed.length === 1) {
    return projectToModel(parseProjectTree(projects[0].file.text));
  }

  const model = createBlankModel();
  let sawContext = false;
  let sawChild = false;

  for (const { file, data } of parsed) {
    if (looksLikeCombined(data)) {
      return parseCombinedModel(file.text);
    }
    if (looksLikeProject(data)) {
      return projectToModel(parseProjectTree(file.text));
    }
    if (looksLikeA0(data) && typeof data.name !== "string") {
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
      const parsedContext = parseAMinus0Yaml(file.text);
      model.systemName = parsedContext.systemName;
      model.description = parsedContext.description;
      model.note = parsedContext.note;
      model.proposal = parsedContext.proposal;
      model.diagrams["A-0"] = {
        node: "A-0",
        title: parsedContext.activity.name || parsedContext.systemName,
        activities: [parsedContext.activity],
      };
      sawContext = true;
      continue;
    }
    throw new Error(`無法辨識 ${file.name} 的 YAML 結構。`);
  }

  void contexts;
  void children;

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

  return canonicalizeModel(model);
}

function dumpItem(item: IcomItem): string {
  if (item.branch?.trim()) {
    return `{ name: ${yamlScalar(item.name)}, type: ${yamlScalar(item.type)}, branch: ${yamlScalar(item.branch.trim())} }`;
  }
  if (item.code?.trim()) return yamlScalar(item.code.trim());
  const local = item.local ? ", local: true" : "";
  return `{ name: ${yamlScalar(item.name)}, type: ${yamlScalar(item.type)}${local} }`;
}

function dumpItems(items: IcomItem[], indent: string): string {
  if (items.length === 0) return "[]";
  const lines = ["["];
  for (const item of items) {
    lines.push(`${indent}  ${dumpItem(item)},`);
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
  const canonical = canonicalizeModel(model);
  model = canonical;
  const activity = model.diagrams["A-0"]?.activities[0];
  if (!activity) throw new Error("模型缺少 A-0。");
  const lines = [
    `name: ${yamlScalar(model.systemName || activity.name)}`,
    `description: ${yamlScalar(model.description || activity.description)}`,
  ];
  if ((model.note || activity.note || "").trim()) {
    lines.push(`note: ${yamlScalar(model.note || activity.note || "")}`);
  }
  lines.push(
    `inputs: ${dumpItems(activity.inputs, "")}`,
    `outputs: ${dumpItems(activity.outputs, "")}`,
    `controls: ${dumpItems(activity.controls, "")}`,
    `mechanisms: ${dumpItems(activity.mechanisms, "")}`
  );
  if (model.proposal && Object.keys(model.proposal).length) {
    lines.push("proposal:");
    for (const key of PLAN_KEYS) {
      const value = model.proposal[key];
      if (value) lines.push(`  ${key}: ${yamlScalar(value)}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

export function dumpDecompositionYaml(model: Idef0Model, node: string): string {
  model = canonicalizeModel(model);
  const diagram = model.diagrams[node];
  if (!diagram) throw new Error(`模型缺少 ${node}。`);
  const lines = [`diagram: ${yamlScalar(diagram.title || model.systemName)}`, "process:"];
  for (const activity of diagram.activities) {
    lines.push(`  - id: ${activity.number}`);
    lines.push(`    name: ${yamlScalar(activity.name)}`);
    lines.push(`    description: ${yamlScalar(activity.description)}`);
    if (activity.note?.trim()) {
      lines.push(`    note: ${yamlScalar(activity.note)}`);
    }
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
    lines.push(`${pad}  ${dumpItem(item)},`);
  }
  lines.push(`${pad}]`);
  return lines.join("\n");
}

export function dumpCombinedYaml(model: Idef0Model): string {
  model = canonicalizeModel(model);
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
      if (cloned.note.trim()) {
        lines.push(`        note: ${yamlScalar(cloned.note)}`);
      }
      lines.push(`        inputs: ${indentDump(cloned.inputs, 8)}`);
      lines.push(`        outputs: ${indentDump(cloned.outputs, 8)}`);
      lines.push(`        controls: ${indentDump(cloned.controls, 8)}`);
      lines.push(`        mechanisms: ${indentDump(cloned.mechanisms, 8)}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

function serializeProjectItems(items: IcomItem[]): unknown[] {
  return items.map((item) => {
    if (item.branch?.trim()) {
      return { name: item.name, type: item.type, branch: item.branch.trim() };
    }
    if (item.code?.trim()) return item.code.trim();
    const payload: { name: string; type: string; local?: boolean } = {
      name: item.name,
      type: item.type,
    };
    if (item.local) payload.local = true;
    return payload;
  });
}

function serializeProjectNode(node: ReturnType<typeof modelToProject>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (node.id) payload.id = node.id;
  payload.name = node.name;
  payload.description = node.description;
  payload.note = node.note;
  payload.inputs = serializeProjectItems(node.inputs);
  payload.outputs = serializeProjectItems(node.outputs);
  payload.controls = serializeProjectItems(node.controls);
  payload.mechanisms = serializeProjectItems(node.mechanisms);
  if (node.types) {
    payload.types = node.types.map((entry) => ({
      id: Number.isInteger(Number(entry.id)) ? Number(entry.id) : entry.id,
      name: entry.name,
    }));
  }
  payload.process = node.process.map((child) => serializeProjectNode(child));
  if (node.proposal && Object.keys(node.proposal).length) {
    payload.proposal = node.proposal;
  }
  return payload;
}

export function dumpProjectYaml(model: Idef0Model): string {
  return stringifyYaml(serializeProjectNode(modelToProject(canonicalizeModel(model))), {
    lineWidth: 0,
  });
}

export function dumpLayerYaml(model: Idef0Model, node: string): string {
  const canonical = canonicalizeModel(model);
  if (node === "A-0") return dumpAMinus0Yaml(canonical);
  const diagram = canonical.diagrams[node];
  if (!diagram) throw new Error(`模型缺少 ${node}。`);
  const payload = {
    diagram: diagram.title || canonical.systemName,
    process: diagram.activities.map((activity) => ({
      id: activity.number,
      name: activity.name,
      description: activity.description,
      note: activity.note ?? "",
      inputs: serializeProjectItems(activity.inputs),
      outputs: serializeProjectItems(activity.outputs),
      controls: serializeProjectItems(activity.controls),
      mechanisms: serializeProjectItems(activity.mechanisms),
    })),
  };
  return stringifyYaml(payload, { lineWidth: 0 });
}
