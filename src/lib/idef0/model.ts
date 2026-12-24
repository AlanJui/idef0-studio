import { canonicalizeModel } from "./icom-ref";
import type { Activity, Diagram, IcomItem, IcomKind, Idef0Model } from "./types";

export function emptyIcom(): IcomItem {
  return { name: "", type: "" };
}

export function cloneItem(item: IcomItem): IcomItem {
  const cloned: IcomItem = { name: item.name, type: item.type };
  if (item.code?.trim()) cloned.code = item.code.trim();
  if (item.local) cloned.local = true;
  if (item.branch?.trim()) cloned.branch = item.branch.trim();
  return cloned;
}

export function cloneActivity(activity: Activity): Activity {
  return {
    ...activity,
    note: activity.note ?? "",
    inputs: activity.inputs.map(cloneItem),
    controls: activity.controls.map(cloneItem),
    outputs: activity.outputs.map(cloneItem),
    mechanisms: activity.mechanisms.map(cloneItem),
  };
}

export function cloneModel(model: Idef0Model): Idef0Model {
  const diagrams: Record<string, Diagram> = {};
  for (const [node, diagram] of Object.entries(model.diagrams)) {
    diagrams[node] = {
      node: diagram.node,
      title: diagram.title,
      activities: diagram.activities.map(cloneActivity),
    };
  }
  return {
    systemName: model.systemName,
    description: model.description,
    note: model.note ?? "",
    proposal: model.proposal ? { ...model.proposal } : undefined,
    types: (model.types ?? []).map((entry) => ({ id: entry.id, name: entry.name })),
    diagrams,
  };
}

export function itemKey(item: IcomItem): string {
  const name = item.name.trim();
  if (name) return name;
  return item.code?.trim() ?? "";
}

export function itemLabel(item: IcomItem): string {
  const name = item.name.trim();
  const type = item.type.trim();
  if (name && type) return `${name}（${type}）`;
  return name || type;
}

export function normalizeItems(items: IcomItem[] | undefined): IcomItem[] {
  if (!items) return [];
  return items
    .map((item) => {
      const next: IcomItem = {
        name: String(item?.name ?? "").trim(),
        type: String(item?.type ?? "").trim(),
      };
      const code = String(item?.code ?? "").trim();
      if (code) next.code = code;
      if (item?.local) next.local = true;
      const branch = String(item?.branch ?? "").trim();
      if (branch) next.branch = branch;
      return next;
    })
    .filter((item) => item.name || item.type || item.code);
}

export function emptyActivity(id: string, number: number, name = ""): Activity {
  return {
    id,
    number,
    name,
    description: "",
    note: "",
    inputs: [],
    controls: [],
    outputs: [],
    mechanisms: [],
  };
}

export function contextActivity(model: Idef0Model): Activity | undefined {
  return model.diagrams["A-0"]?.activities[0];
}

export function childDiagramNode(activityId: string): string {
  if (activityId === "A0") return "A0";
  return activityId;
}

export function parentDiagramNode(diagramNode: string): string | null {
  if (diagramNode === "A-0") return null;
  if (diagramNode === "A0") return "A-0";
  const digits = diagramNode.replace(/^A/, "");
  if (digits.length <= 1) return "A0";
  return `A${digits.slice(0, -1)}`;
}

export function parentActivityId(diagramNode: string): string | null {
  if (diagramNode === "A-0") return null;
  if (diagramNode === "A0") return "A0";
  return diagramNode;
}

export function activityIdFor(diagramNode: string, number: number): string {
  if (diagramNode === "A-0") return "A0";
  if (diagramNode === "A0") return `A${number}`;
  return `${diagramNode}${number}`;
}

export function listDiagramNodes(model: Idef0Model): string[] {
  const nodes = Object.keys(model.diagrams);
  return nodes.sort(compareDiagramNodes);
}

export function compareDiagramNodes(a: string, b: string): number {
  if (a === b) return 0;
  if (a === "A-0") return -1;
  if (b === "A-0") return 1;
  if (a === "A0") return -1;
  if (b === "A0") return 1;
  const da = a.replace(/^A/, "");
  const db = b.replace(/^A/, "");
  if (da.length !== db.length) return da.length - db.length;
  return da.localeCompare(db, "en", { numeric: true });
}

export function findActivity(
  model: Idef0Model,
  activityId: string
): { diagram: Diagram; activity: Activity } | undefined {
  for (const diagram of Object.values(model.diagrams)) {
    const activity = diagram.activities.find((item) => item.id === activityId);
    if (activity) return { diagram, activity };
  }
  return undefined;
}

export function itemsOf(activity: Activity, kind: IcomKind): IcomItem[] {
  return activity[`${kind}s` as `${IcomKind}s`];
}

export function setItems(
  activity: Activity,
  kind: IcomKind,
  items: IcomItem[]
): Activity {
  return { ...activity, [`${kind}s`]: items };
}

export function collectNames(items: IcomItem[]): Set<string> {
  return new Set(items.map(itemKey).filter(Boolean));
}

export function uniqueItems(items: IcomItem[]): IcomItem[] {
  const seen = new Set<string>();
  const result: IcomItem[] = [];
  for (const item of items) {
    const key = itemKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(cloneItem(item));
  }
  return result;
}

export function createBlankModel(systemName = "未命名系統"): Idef0Model {
  const context = emptyActivity("A0", 0, systemName);
  return {
    systemName,
    description: "",
    note: "",
    types: [],
    diagrams: {
      "A-0": {
        node: "A-0",
        title: systemName,
        activities: [context],
      },
    },
  };
}

export function decomposeActivity(
  model: Idef0Model,
  activityId: string,
  childCount = 3
): Idef0Model {
  const found = findActivity(model, activityId);
  if (!found) return model;
  const next = cloneModel(model);
  const node = childDiagramNode(activityId);
  const count = Math.min(7, Math.max(2, childCount));
  const parent = found.activity;
  const activities: Activity[] = [];
  for (let i = 1; i <= count; i += 1) {
    const child = emptyActivity(
      activityIdFor(node, i),
      i,
      `${parent.name || activityId}－子功能 ${i}`
    );
    if (i === 1) child.inputs = parent.inputs.map(cloneItem);
    if (i === count) child.outputs = parent.outputs.map(cloneItem);
    child.controls = parent.controls.map(cloneItem);
    activities.push(child);
  }
  next.diagrams[node] = {
    node,
    title: parent.name || node,
    activities,
  };
  return canonicalizeModel(next);
}

export function updateDiagram(
  model: Idef0Model,
  node: string,
  updater: (diagram: Diagram) => Diagram
): Idef0Model {
  const current = model.diagrams[node];
  if (!current) return model;
  const next = cloneModel(model);
  next.diagrams[node] = updater(next.diagrams[node]);
  if (node === "A-0") {
    const context = next.diagrams["A-0"].activities[0];
    if (context) {
      next.systemName = context.name || next.systemName;
      next.description = context.description;
      next.note = context.note ?? "";
      next.diagrams["A-0"].title = context.name || next.diagrams["A-0"].title;
    }
  }
  return next;
}

export function updateActivity(
  model: Idef0Model,
  node: string,
  activityId: string,
  updater: (activity: Activity) => Activity
): Idef0Model {
  return updateDiagram(model, node, (diagram) => ({
    ...diagram,
    activities: diagram.activities.map((activity) =>
      activity.id === activityId ? updater(cloneActivity(activity)) : activity
    ),
  }));
}

export function addProcess(model: Idef0Model, node: string): Idef0Model {
  return addNamedProcesses(model, node, [`子功能 ${(model.diagrams[node]?.activities.length ?? 0) + 1}`]);
}

export function addNamedProcesses(
  model: Idef0Model,
  node: string,
  names: string[]
): Idef0Model {
  const diagram = model.diagrams[node];
  const cleaned = names.map((name) => name.trim()).filter(Boolean);
  if (!diagram || node === "A-0" || cleaned.length === 0) return model;
  if (diagram.activities.length + cleaned.length > 7) return model;
  return updateDiagram(model, node, (current) => {
    const activities = [...current.activities];
    for (const name of cleaned) {
      const number = activities.length + 1;
      activities.push(emptyActivity(activityIdFor(node, number), number, name));
    }
    return { ...current, activities };
  });
}

function collectDescendantNodes(model: Idef0Model, activityId: string): string[] {
  const nodes: string[] = [];
  const childNode = childDiagramNode(activityId);
  const diagram = model.diagrams[childNode];
  if (!diagram) return nodes;
  nodes.push(childNode);
  for (const activity of diagram.activities) {
    nodes.push(...collectDescendantNodes(model, activity.id));
  }
  return nodes;
}

function remapDiagramTree(
  model: Idef0Model,
  fromNode: string,
  toNode: string
): void {
  if (fromNode === toNode) return;
  const diagram = model.diagrams[fromNode];
  if (!diagram) return;
  delete model.diagrams[fromNode];
  const activities = diagram.activities.map((activity, index) => {
    const number = index + 1;
    const nextId = activityIdFor(toNode, number);
    const oldChild = childDiagramNode(activity.id);
    const newChild = childDiagramNode(nextId);
    if (model.diagrams[oldChild]) remapDiagramTree(model, oldChild, newChild);
    return { ...cloneActivity(activity), id: nextId, number };
  });
  model.diagrams[toNode] = {
    node: toNode,
    title: diagram.title,
    activities,
  };
}

export function removeProcess(
  model: Idef0Model,
  node: string,
  activityId: string
): Idef0Model {
  const diagram = model.diagrams[node];
  if (!diagram || node === "A-0") return model;
  const next = cloneModel(model);
  for (const descendant of collectDescendantNodes(next, activityId)) {
    delete next.diagrams[descendant];
  }
  const kept = next.diagrams[node].activities.filter(
    (activity) => activity.id !== activityId
  );
  const remapped: Activity[] = [];
  for (const [index, activity] of kept.entries()) {
    const number = index + 1;
    const nextId = activityIdFor(node, number);
    const oldChild = childDiagramNode(activity.id);
    const newChild = childDiagramNode(nextId);
    if (oldChild !== newChild && next.diagrams[oldChild]) {
      remapDiagramTree(next, oldChild, newChild);
    }
    remapped.push({ ...cloneActivity(activity), id: nextId, number });
  }
  if (remapped.length === 0) {
    delete next.diagrams[node];
  } else {
    next.diagrams[node] = { ...next.diagrams[node], activities: remapped };
  }
  return next;
}

function remapInternalOutputCodes(
  model: Idef0Model,
  idMap: Map<string, string>,
) {
  for (const diagram of Object.values(model.diagrams)) {
    for (const activity of diagram.activities) {
      for (const kind of ["inputs", "controls"] as const) {
        activity[kind] = activity[kind].map((item) => {
          const code = item.code?.trim() ?? "";
          const match = code.match(/^(A\d+)\.O(\d+)$/);
          if (!match) return item;
          const nextId = idMap.get(match[1]!);
          if (!nextId || nextId === match[1]) return item;
          return { ...cloneItem(item), code: `${nextId}.O${match[2]}` };
        });
      }
    }
  }
}

function planDescendantIds(
  model: Idef0Model,
  oldActivityId: string,
  newActivityId: string,
  idMap: Map<string, string>,
) {
  idMap.set(oldActivityId, newActivityId);
  const oldChild = childDiagramNode(oldActivityId);
  const diagram = model.diagrams[oldChild];
  if (!diagram) return;
  const newChild = childDiagramNode(newActivityId);
  diagram.activities.forEach((child, index) => {
    planDescendantIds(model, child.id, activityIdFor(newChild, index + 1), idMap);
  });
}

function rebuildMovedDiagrams(
  model: Idef0Model,
  oldActivityId: string,
  newActivityId: string,
  rebuilt: Record<string, Diagram>,
  staleKeys: Set<string>,
) {
  const oldKey = childDiagramNode(oldActivityId);
  const diagram = model.diagrams[oldKey];
  if (!diagram) return;
  staleKeys.add(oldKey);
  const newKey = childDiagramNode(newActivityId);
  rebuilt[newKey] = {
    node: newKey,
    title: diagram.title,
    activities: diagram.activities.map((child, index) => {
      const nextId = activityIdFor(newKey, index + 1);
      rebuildMovedDiagrams(model, child.id, nextId, rebuilt, staleKeys);
      return { ...cloneActivity(child), id: nextId, number: index + 1 };
    }),
  };
}

export function moveProcess(
  model: Idef0Model,
  node: string,
  activityId: string,
  delta: -1 | 1,
): Idef0Model {
  const diagram = model.diagrams[node];
  if (!diagram || node === "A-0") return model;
  const index = diagram.activities.findIndex((activity) => activity.id === activityId);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= diagram.activities.length) return model;
  const next = cloneModel(model);
  const activities = [...next.diagrams[node].activities];
  const [moved] = activities.splice(index, 1);
  activities.splice(target, 0, moved!);
  next.diagrams[node] = { ...next.diagrams[node], activities };

  const idMap = new Map<string, string>();
  activities.forEach((activity, position) => {
    planDescendantIds(next, activity.id, activityIdFor(node, position + 1), idMap);
  });

  const rebuilt: Record<string, Diagram> = {};
  const staleKeys = new Set<string>();
  activities.forEach((activity, position) => {
    rebuildMovedDiagrams(
      next,
      activity.id,
      activityIdFor(node, position + 1),
      rebuilt,
      staleKeys,
    );
  });
  for (const key of staleKeys) delete next.diagrams[key];
  Object.assign(next.diagrams, rebuilt);

  next.diagrams[node] = {
    ...next.diagrams[node],
    activities: activities.map((activity, position) => ({
      ...cloneActivity(activity),
      id: activityIdFor(node, position + 1),
      number: position + 1,
    })),
  };
  remapInternalOutputCodes(next, idMap);
  return canonicalizeModel(next);
}

function renumberLayer(
  model: Idef0Model,
  node: string,
  activities: Activity[],
): Idef0Model {
  const idMap = new Map<string, string>();
  activities.forEach((activity, position) => {
    planDescendantIds(model, activity.id, activityIdFor(node, position + 1), idMap);
  });

  const rebuilt: Record<string, Diagram> = {};
  const staleKeys = new Set<string>();
  activities.forEach((activity, position) => {
    rebuildMovedDiagrams(
      model,
      activity.id,
      activityIdFor(node, position + 1),
      rebuilt,
      staleKeys,
    );
  });
  for (const key of staleKeys) delete model.diagrams[key];
  Object.assign(model.diagrams, rebuilt);

  model.diagrams[node] = {
    ...model.diagrams[node],
    activities: activities.map((activity, position) => ({
      ...cloneActivity(activity),
      id: activityIdFor(node, position + 1),
      number: position + 1,
    })),
  };
  remapInternalOutputCodes(model, idMap);
  return canonicalizeModel(model);
}

/** Insert a sibling before or after the selected activity, then renumber the layer. */
export function insertProcess(
  model: Idef0Model,
  node: string,
  activityId: string | null,
  place: "before" | "after" | "end",
  name = "",
): Idef0Model {
  const diagram = model.diagrams[node];
  if (!diagram || node === "A-0") return model;
  if (diagram.activities.length >= 7) return model;
  const next = cloneModel(model);
  const activities = [...next.diagrams[node].activities];
  const created = emptyActivity(`__new_${node}`, activities.length + 1, name);
  if (place === "end" || !activityId) {
    activities.push(created);
  } else {
    const index = activities.findIndex((activity) => activity.id === activityId);
    if (index < 0) return model;
    activities.splice(place === "before" ? index : index + 1, 0, created);
  }
  next.diagrams[node] = { ...next.diagrams[node], activities };
  return renumberLayer(next, node, activities);
}

export function diagramTitle(model: Idef0Model, node: string): string {
  const diagram = model.diagrams[node];
  if (!diagram) return node;
  if (node === "A-0") return `${model.systemName}｜A-0 黑箱`;
  return `${diagram.title}｜${node}`;
}

export type ProjectNode = {
  id?: string;
  name: string;
  description: string;
  note: string;
  inputs: IcomItem[];
  controls: IcomItem[];
  outputs: IcomItem[];
  mechanisms: IcomItem[];
  process: ProjectNode[];
  proposal?: Idef0Model["proposal"];
  types?: Idef0Model["types"];
};

function expectedProcessId(diagramNode: string, index: number): string {
  return activityIdFor(diagramNode, index + 1);
}

function assertProcessId(child: ProjectNode, expected: string) {
  const given = child.id?.trim();
  if (!given) return;
  if (given !== expected) {
    throw new Error(`process 的 id 應為 ${expected}，實際為 ${given}`);
  }
}

function activityToNode(model: Idef0Model, activity: Activity): ProjectNode {
  const childNode = childDiagramNode(activity.id);
  const children = model.diagrams[childNode]?.activities ?? [];
  const node: ProjectNode = {
    name: activity.name,
    description: activity.description,
    note: activity.note ?? "",
    inputs: activity.inputs.map(cloneItem),
    controls: activity.controls.map(cloneItem),
    outputs: activity.outputs.map(cloneItem),
    mechanisms: activity.mechanisms.map(cloneItem),
    process: children.map((child) => activityToNode(model, child)),
  };
  if (activity.id !== "A0") node.id = activity.id;
  return node;
}

export function modelToProject(model: Idef0Model): ProjectNode {
  const context = contextActivity(model) ?? emptyActivity("A0", 0, model.systemName);
  const tree = activityToNode(model, context);
  tree.name = model.systemName || context.name;
  tree.description = model.description || context.description;
  tree.note = model.note || context.note || "";
  if (model.proposal && Object.keys(model.proposal).length > 0) {
    tree.proposal = { ...model.proposal };
  }
  tree.types = (model.types ?? []).map((entry) => ({ id: entry.id, name: entry.name }));
  return tree;
}

function fillDiagrams(
  diagrams: Record<string, Diagram>,
  node: ProjectNode,
  activityId: string
) {
  if (!node.process.length) return;
  const diagramNode = childDiagramNode(activityId);
  diagrams[diagramNode] = {
    node: diagramNode,
    title: node.name,
    activities: node.process.map((child, index) => {
      const number = index + 1;
      const id = expectedProcessId(diagramNode, index);
      assertProcessId(child, id);
      const activity: Activity = {
        id,
        number,
        name: child.name,
        description: child.description,
        note: child.note,
        inputs: child.inputs.map(cloneItem),
        controls: child.controls.map(cloneItem),
        outputs: child.outputs.map(cloneItem),
        mechanisms: child.mechanisms.map(cloneItem),
      };
      fillDiagrams(diagrams, child, id);
      return activity;
    }),
  };
}

export function projectToModel(tree: ProjectNode): Idef0Model {
  const context: Activity = {
    id: "A0",
    number: 0,
    name: tree.name,
    description: tree.description,
    note: tree.note,
    inputs: tree.inputs.map(cloneItem),
    controls: tree.controls.map(cloneItem),
    outputs: tree.outputs.map(cloneItem),
    mechanisms: tree.mechanisms.map(cloneItem),
  };
  const diagrams: Record<string, Diagram> = {
    "A-0": {
      node: "A-0",
      title: tree.name,
      activities: [context],
    },
  };
  fillDiagrams(diagrams, tree, "A0");
  return canonicalizeModel({
    systemName: tree.name,
    description: tree.description,
    note: tree.note,
    proposal: tree.proposal ? { ...tree.proposal } : undefined,
    types: tree.types ? tree.types.map((entry) => ({ ...entry })) : [],
    diagrams,
  });
}

export function attachProcess(
  model: Idef0Model,
  activityId: string,
  children: ProjectNode[]
): Idef0Model {
  const found = findActivity(model, activityId);
  if (!found || children.length === 0) return model;
  if (children.length > 7) {
    throw new Error("同層最多 7 個功能");
  }
  const next = cloneModel(model);
  for (const descendant of collectDescendantNodes(next, activityId)) {
    delete next.diagrams[descendant];
  }
  const host = findActivity(next, activityId);
  if (!host) return model;
  const diagramNode = childDiagramNode(activityId);
  next.diagrams[diagramNode] = {
    node: diagramNode,
    title: host.activity.name || diagramNode,
    activities: children.map((child, index) => {
      const number = index + 1;
      const id = expectedProcessId(diagramNode, index);
      assertProcessId(child, id);
      return {
        id,
        number,
        name: child.name,
        description: child.description,
        note: child.note,
        inputs: child.inputs.map(cloneItem),
        controls: child.controls.map(cloneItem),
        outputs: child.outputs.map(cloneItem),
        mechanisms: child.mechanisms.map(cloneItem),
      };
    }),
  };
  for (const [index, child] of children.entries()) {
    fillDiagrams(next.diagrams, child, activityIdFor(diagramNode, index + 1));
  }
  return canonicalizeModel(next);
}

export function ensureActivityNotes(model: Idef0Model): Idef0Model {
  const next = cloneModel(model);
  for (const diagram of Object.values(next.diagrams)) {
    diagram.activities = diagram.activities.map((activity) => ({
      ...activity,
      note: activity.note ?? "",
    }));
  }
  next.note = next.note ?? next.diagrams["A-0"]?.activities[0]?.note ?? "";
  return next;
}
