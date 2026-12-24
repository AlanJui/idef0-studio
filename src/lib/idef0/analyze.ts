import {
  childDiagramNode,
  contextActivity,
  findActivity,
  itemKey,
  parentActivityId,
  parentDiagramNode,
} from "./model";
import { canonicalizeModel, parseIcomCode, resolveItem, withResolvedIcom } from "./icom-ref";
import { workbenchItemName } from "./icom-label";
import { ICOM_SHORT, type Activity, type IcomItem, type IcomKind, type Idef0Model } from "./types";

export const ICOM_KEYS: IcomKind[] = ["input", "control", "output", "mechanism"];
export const ICOM_AUDIT_LABEL: Record<IcomKind, string> = {
  input: "I 輸入",
  control: "C 控制",
  output: "O 輸出",
  mechanism: "M 機制",
};

export type DiagramLink = {
  s: number | null;
  r?: number;
  d: number | null;
  j?: number;
  t: number;
  v: IcomItem;
};

export type DiagramIssue = {
  msg: string;
  kind?: IcomKind;
  item?: IcomItem;
  to?: "parent" | "child";
};

function itemsOf(activity: Activity, kind: IcomKind): IcomItem[] {
  if (kind === "input") return activity.inputs;
  if (kind === "control") return activity.controls;
  if (kind === "output") return activity.outputs;
  return activity.mechanisms;
}

function same(a: IcomItem, b: IcomItem): boolean {
  return itemKey(a) === itemKey(b);
}

function parentMatch(
  parent: Activity,
  kind: IcomKind,
  item: IcomItem,
): IcomItem | undefined {
  const named = itemsOf(parent, kind).find((candidate) => same(item, candidate));
  if (named) return named;
  const parsed = parseIcomCode(item.branch ?? "");
  if (!parsed || parsed.kind !== kind) return undefined;
  return itemsOf(parent, kind)[parsed.index];
}

function assignedFromParent(
  parent: Activity,
  nodes: Activity[],
  kind: IcomKind,
  parentItem: IcomItem,
  index: number,
): boolean {
  const code = `${ICOM_SHORT[kind]}${index + 1}`;
  return nodes.some((node) =>
    itemsOf(node, kind).some(
      (item) => same(item, parentItem) || item.branch?.trim() === code,
    ),
  );
}

export function analyzeDiagram(
  parent: Activity,
  nodes: Activity[],
  black: boolean
): { links: DiagramLink[]; issues: DiagramIssue[] } {
  const links: DiagramLink[] = [];
  const issues: DiagramIssue[] = [];
  const outs = nodes.flatMap((node, i) =>
    node.outputs.map((v, j) => ({ v, i, j, used: false }))
  );
  const ext: IcomItem[][] = ICOM_KEYS.map(() => []);

  function warn(msg: string, kind?: IcomKind, item?: IcomItem, to?: "parent" | "child") {
    issues.push({ msg, kind, item, to });
  }

  nodes.forEach((node, i) => {
    if (!node.outputs.length) warn(`${node.name} 缺少輸出`);
    ICOM_KEYS.forEach((kind, t) => {
      itemsOf(node, kind).forEach((v, j) => {
        if (itemsOf(node, kind).slice(0, j).some((other) => same(other, v))) {
          warn(`${node.name} 重複 ${v.name}`);
        }
        if (t === 2) return;
        const sources =
          t === 3
            ? []
            : outs.filter((output) => output.i !== i && same(output.v, v));
        const source = sources.length === 1 ? sources[0] : null;
        if (sources.length > 1) warn(`${v.name} 來源不唯一，請改名`);
        if (source) {
          source.used = true;
          if (source.v.type !== v.type) warn(`${v.name} 內部型別不一致`);
          if (itemsOf(parent, kind).some((item) => same(item, v))) {
            warn(`${v.name} 同時有外部與內部來源，圖採內部`);
          }
        } else {
          ext[t].push(v);
        }
        links.push({ s: source?.i ?? null, r: source?.j, d: i, j, t, v });
      });
    });
  });

  outs.forEach(({ v, i, j, used }) => {
    if (outs.some((output) => output.i !== i && same(output.v, v))) {
      warn(`${v.name} 有多個產出者`);
    }
    if (!used || parent.outputs.some((item) => same(v, item))) {
      ext[2].push(v);
      links.push({ s: i, r: j, d: null, t: 2, v });
    }
  });

  if (!black) {
    if (nodes.length < 2) warn("分解圖建議配置 2–7 個功能");
    ICOM_KEYS.forEach((kind, t) => {
      itemsOf(parent, kind).forEach((v, index) => {
        if (!ext[t].some((item) => same(v, item)) && !assignedFromParent(parent, nodes, kind, v, index)) {
          const noun = ICOM_AUDIT_LABEL[kind].replace(/^[ICOM]\s+/, "");
          warn(
            `未分配 ${ICOM_SHORT[kind]}${index + 1} ${noun} · ${workbenchItemName(v, kind)}`,
            kind,
            v,
            "child",
          );
        }
      });
      ext[t].forEach((v) => {
        const match = parentMatch(parent, kind, v);
        if (!match && !v.local) {
          warn(`上層未列 ${ICOM_AUDIT_LABEL[kind]} · ${v.name}`, kind, v, "parent");
        } else if (match && match.type !== v.type) {
          warn(`${v.name} 上下層型別不一致`);
        }
      });
    });
  }

  return { links, issues };
}

export function parentForDiagram(
  model: Idef0Model,
  node: string
): Activity | undefined {
  const resolved = withResolvedIcom(model);
  if (node === "A-0") return contextActivity(resolved);
  const parentNode = parentDiagramNode(node);
  const parentId = parentActivityId(node);
  if (!parentNode || !parentId) return undefined;
  return resolved.diagrams[parentNode]?.activities.find((activity) => activity.id === parentId);
}

export function analyzeCurrent(model: Idef0Model, node: string) {
  const resolved = withResolvedIcom(model);
  const parent = parentForDiagram(resolved, node);
  const nodes =
    node === "A-0"
      ? resolved.diagrams["A-0"]?.activities ?? []
      : resolved.diagrams[node]?.activities ?? [];
  if (!parent) return { links: [] as DiagramLink[], issues: [] as DiagramIssue[] };
  return analyzeDiagram(parent, nodes, node === "A-0");
}

export function countDiagramIssues(model: Idef0Model, node: string): number {
  if (node === "A-0") return 0;
  return analyzeCurrent(model, node).issues.length;
}

export function totalDecompositionIssues(model: Idef0Model): number {
  let total = 0;
  function walk(activityId: string) {
    const child = childDiagramNode(activityId);
    const diagram = model.diagrams[child];
    if (!diagram) return;
    total += analyzeCurrent(model, child).issues.length;
    for (const activity of diagram.activities) walk(activity.id);
  }
  const context = contextActivity(model);
  if (context) walk(context.id);
  return total;
}

export function applyIssueFix(
  model: Idef0Model,
  node: string,
  selectedId: string,
  issue: DiagramIssue
): Idef0Model {
  if (!issue.kind || !issue.item || !issue.to) return model;
  const targetId = issue.to === "parent" ? parentActivityId(node) : selectedId;
  if (!targetId) return model;
  const resolved = withResolvedIcom(model);
  const found = findActivity(resolved, targetId);
  if (!found) return model;
  const field = `${issue.kind}s` as "inputs" | "controls" | "outputs" | "mechanisms";
  if (found.activity[field].some((item) => itemKey(item) === itemKey(issue.item!))) {
    return model;
  }
  const next = structuredClone(model) as Idef0Model;
  const target = findActivity(next, targetId);
  if (!target) return model;
  target.activity[field] = [
    ...target.activity[field],
    { name: issue.item.name, type: issue.item.type },
  ];
  if (targetId === "A0" && next.diagrams["A-0"]?.activities[0]) {
    next.diagrams["A-0"].activities[0] = target.activity;
  }
  return canonicalizeModel(next);
}

/** Keep a lower-layer flow on this diagram instead of promoting it upward. */
export function markLocalOnly(
  model: Idef0Model,
  node: string,
  issue: DiagramIssue,
): Idef0Model {
  if (!issue.kind || !issue.item || issue.to !== "parent" || node === "A-0") {
    return model;
  }
  const next = structuredClone(model) as Idef0Model;
  const diagram = next.diagrams[node];
  if (!diagram) return model;
  const targetName = issue.item.name.trim();
  let marked = false;
  for (const activity of diagram.activities) {
    const field = `${issue.kind}s` as "inputs" | "controls" | "outputs" | "mechanisms";
    activity[field] = activity[field].map((item) => {
      const resolved = resolveItem(model, node, issue.kind!, item);
      if (resolved.name.trim() !== targetName) return item;
      marked = true;
      const kept = { ...item, local: true };
      delete kept.code;
      delete kept.branch;
      if (!kept.name) {
        kept.name = resolved.name;
        kept.type = item.type || resolved.type;
      }
      return kept;
    });
  }
  return marked ? canonicalizeModel(next) : model;
}
