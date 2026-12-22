import {
  childDiagramNode,
  cloneActivity,
  cloneItem,
  cloneModel,
  contextActivity,
  itemsOf,
  listDiagramNodes,
  parentActivityId,
  parentDiagramNode,
  setItems,
} from "./model";
import {
  ICOM_SHORT,
  type Activity,
  type IcomItem,
  type IcomKind,
  type Idef0Model,
} from "./types";

const ICOM_KINDS: IcomKind[] = ["input", "control", "output", "mechanism"];
const CODE_RE = /^([ICOM])(\d+)$/;

export function isIcomCode(value: string): boolean {
  return CODE_RE.test(value.trim());
}

export function icomCodeAt(kind: IcomKind, index: number): string {
  return `${ICOM_SHORT[kind]}${index + 1}`;
}

export function parseIcomCode(
  code: string,
): { kind: IcomKind; index: number } | null {
  const match = code.trim().match(CODE_RE);
  if (!match) return null;
  const letter = match[1];
  const kind = (Object.keys(ICOM_SHORT) as IcomKind[]).find(
    (item) => ICOM_SHORT[item] === letter,
  );
  if (!kind) return null;
  const index = Number(match[2]) - 1;
  if (!Number.isInteger(index) || index < 0) return null;
  return { kind, index };
}

export function itemCode(item: IcomItem): string {
  return item.code?.trim() ?? "";
}

function parentActivity(
  model: Idef0Model,
  node: string,
): Activity | undefined {
  if (node === "A-0") return contextActivity(model);
  const parentNode = parentDiagramNode(node);
  const parentId = parentActivityId(node);
  if (!parentNode || !parentId) return undefined;
  return model.diagrams[parentNode]?.activities.find(
    (activity) => activity.id === parentId,
  );
}

function namedItem(item: IcomItem): IcomItem {
  return { name: item.name.trim(), type: item.type.trim() };
}

/** Resolve a child connection to the parent flow's current name and type. */
export function resolveItem(
  model: Idef0Model,
  diagramNode: string,
  kind: IcomKind,
  item: IcomItem,
): IcomItem {
  const code = itemCode(item);
  if (!code || diagramNode === "A-0") return namedItem(item);
  const parsed = parseIcomCode(code);
  if (!parsed || parsed.kind !== kind) return namedItem(item);
  const parent = parentActivity(model, diagramNode);
  const parentItem = parent ? itemsOf(parent, kind)[parsed.index] : undefined;
  if (!parentItem) return { name: code, type: "" };
  const parentNode = parentDiagramNode(diagramNode);
  if (!parentNode || parentNode === "A-0") return namedItem(parentItem);
  return resolveItem(model, parentNode, kind, parentItem);
}

export function resolveActivity(
  model: Idef0Model,
  diagramNode: string,
  activity: Activity,
): Activity {
  const next = cloneActivity(activity);
  if (diagramNode === "A-0") return next;
  for (const kind of ICOM_KINDS) {
    const resolved = itemsOf(next, kind).map((item) =>
      resolveItem(model, diagramNode, kind, item),
    );
    Object.assign(next, setItems(next, kind, resolved));
  }
  return next;
}

/** Clone with child ICOM codes expanded to the current parent names and types. */
export function withResolvedIcom(model: Idef0Model): Idef0Model {
  const next = cloneModel(model);
  for (const node of listDiagramNodes(next)) {
    if (node === "A-0") continue;
    const diagram = next.diagrams[node];
    if (!diagram) continue;
    diagram.activities = diagram.activities.map((activity) =>
      resolveActivity(model, node, activity),
    );
  }
  return next;
}

function resolvedParentItems(
  model: Idef0Model,
  node: string,
  kind: IcomKind,
): IcomItem[] {
  const parent = parentActivity(model, node);
  if (!parent) return [];
  const parentNode = parentDiagramNode(node);
  return itemsOf(parent, kind).map((item) => {
    if (!parentNode || parentNode === "A-0") return namedItem(item);
    return resolveItem(model, parentNode, kind, item);
  });
}

function codedItem(kind: IcomKind, index: number): IcomItem {
  return { name: "", type: "", code: icomCodeAt(kind, index) };
}

function canonicalizeItem(
  model: Idef0Model,
  node: string,
  kind: IcomKind,
  item: IcomItem,
): IcomItem {
  const parentItems = parentActivity(model, node)
    ? itemsOf(parentActivity(model, node)!, kind)
    : [];
  const code = itemCode(item);
  if (code) {
    const parsed = parseIcomCode(code);
    if (parsed?.kind === kind && parentItems[parsed.index]) {
      return codedItem(kind, parsed.index);
    }
  }
  const resolved = resolveItem(model, node, kind, item);
  const parentResolved = resolvedParentItems(model, node, kind);
  if (resolved.name) {
    const index = parentResolved.findIndex(
      (parent) => parent.name.trim() === resolved.name.trim(),
    );
    if (index >= 0) return codedItem(kind, index);
  }
  return namedItem(item.code ? resolved : item);
}

/** Store child boundary connections as ICOM codes; keep internal flows as names. */
export function canonicalizeModel(model: Idef0Model): Idef0Model {
  const next = cloneModel(model);
  const context = contextActivity(next);
  if (context) {
    for (const kind of ICOM_KINDS) {
      const cleaned = itemsOf(context, kind).map((item) => namedItem(item));
      Object.assign(context, setItems(context, kind, cleaned));
    }
  }
  for (const node of listDiagramNodes(next)) {
    if (node === "A-0") continue;
    const diagram = next.diagrams[node];
    if (!diagram) continue;
    diagram.activities = diagram.activities.map((activity) => {
      const updated = cloneActivity(activity);
      for (const kind of ICOM_KINDS) {
        const items = itemsOf(updated, kind).map((item) =>
          canonicalizeItem(next, node, kind, item),
        );
        Object.assign(updated, setItems(updated, kind, items));
      }
      return updated;
    });
  }
  return next;
}

function resolvedNames(
  model: Idef0Model,
  node: string,
  activity: Activity,
  kind: IcomKind,
): string[] {
  const parentNode = node;
  return itemsOf(activity, kind).map((item) => {
    if (parentNode === "A-0") return item.name.trim();
    return resolveItem(model, parentNode, kind, item).name.trim();
  });
}

/** Keep child codes pointing at the same parent flows after a parent ICOM edit. */
export function remapChildIcomCodes(
  model: Idef0Model,
  activityId: string,
  before: Activity,
  after: Activity,
): Idef0Model {
  const childNode = childDiagramNode(activityId);
  const diagram = model.diagrams[childNode];
  if (!diagram) return model;
  const foundParentNode =
    activityId === "A0" ? "A-0" : parentDiagramNode(childNode) ?? "A-0";
  const next = cloneModel(model);
  const child = next.diagrams[childNode];
  if (!child) return next;

  for (const kind of ICOM_KINDS) {
    const beforeNames = resolvedNames(model, foundParentNode, before, kind);
    const afterNames = resolvedNames(next, foundParentNode, after, kind);
    child.activities = child.activities.map((activity) => {
      const updated = cloneActivity(activity);
      const remapped = itemsOf(updated, kind).flatMap((item) => {
        const code = itemCode(item);
        if (!code) return [cloneItem(item)];
        const parsed = parseIcomCode(code);
        if (!parsed || parsed.kind !== kind) return [cloneItem(item)];
        const oldName = beforeNames[parsed.index];
        if (!oldName) return [];
        let nextIndex = afterNames.findIndex((name) => name === oldName);
        // In-place rename or type edit keeps the same parent slot.
        if (nextIndex < 0 && parsed.index < afterNames.length) {
          nextIndex = parsed.index;
        }
        if (nextIndex < 0) return [];
        return [codedItem(kind, nextIndex)];
      });
      Object.assign(updated, setItems(updated, kind, remapped));
      return updated;
    });
  }
  return next;
}

export function displayItem(
  model: Idef0Model,
  diagramNode: string,
  kind: IcomKind,
  item: IcomItem,
): IcomItem {
  return resolveItem(model, diagramNode, kind, item);
}
