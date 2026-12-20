import type { Activity, Diagram, IcomItem, IcomKind, Idef0Model } from "./types";

export function emptyIcom(): IcomItem {
  return { name: "", type: "" };
}

export function cloneItem(item: IcomItem): IcomItem {
  return { name: item.name, type: item.type };
}

export function cloneActivity(activity: Activity): Activity {
  return {
    ...activity,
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
    diagrams,
  };
}

export function itemKey(item: IcomItem): string {
  return item.name.trim();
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
    .map((item) => ({
      name: String(item?.name ?? "").trim(),
      type: String(item?.type ?? "").trim(),
    }))
    .filter((item) => item.name || item.type);
}

export function emptyActivity(id: string, number: number, name = ""): Activity {
  return {
    id,
    number,
    name,
    description: "",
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
  return next;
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
  const diagram = model.diagrams[node];
  if (!diagram || node === "A-0" || diagram.activities.length >= 7) return model;
  const number = diagram.activities.length + 1;
  return updateDiagram(model, node, (current) => ({
    ...current,
    activities: [
      ...current.activities,
      emptyActivity(activityIdFor(node, number), number, `子功能 ${number}`),
    ],
  }));
}

export function removeProcess(
  model: Idef0Model,
  node: string,
  activityId: string
): Idef0Model {
  const diagram = model.diagrams[node];
  if (!diagram || node === "A-0" || diagram.activities.length <= 2) return model;
  const next = updateDiagram(model, node, (current) => {
    const kept = current.activities.filter((activity) => activity.id !== activityId);
    return {
      ...current,
      activities: kept.map((activity, index) => ({
        ...activity,
        number: index + 1,
        id: activityIdFor(node, index + 1),
      })),
    };
  });
  delete next.diagrams[childDiagramNode(activityId)];
  return next;
}

export function diagramTitle(model: Idef0Model, node: string): string {
  const diagram = model.diagrams[node];
  if (!diagram) return node;
  if (node === "A-0") return `${model.systemName}｜A-0 黑箱`;
  return `${diagram.title}｜${node}`;
}
