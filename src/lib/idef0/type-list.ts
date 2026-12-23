import { cloneModel, itemsOf, listDiagramNodes } from "./model";
import type { FlowType, IcomItem, IcomKind, Idef0Model } from "./types";

const ICOM_KINDS: IcomKind[] = ["input", "control", "output", "mechanism"];

export function typeList(model: Idef0Model): FlowType[] {
  return (model.types ?? []).map((entry) => ({
    id: String(entry.id).trim(),
    name: String(entry.name).trim(),
  })).filter((entry) => entry.id && entry.name);
}

export function typeName(model: Idef0Model, typeId: string): string {
  const id = typeId.trim();
  if (!id) return "";
  return typeList(model).find((entry) => entry.id === id)?.name ?? id;
}

export function typeIdForName(model: Idef0Model, name: string): string {
  const text = name.trim();
  if (!text) return "";
  const list = typeList(model);
  return list.find((entry) => entry.id === text)?.id
    ?? list.find((entry) => entry.name === text)?.id
    ?? "";
}

function nextTypeId(types: FlowType[]): string {
  const max = types.reduce((current, entry) => {
    const value = Number(entry.id);
    return Number.isInteger(value) && value > current ? value : current;
  }, 0);
  return String(max + 1);
}

function normalizeDeclared(types: FlowType[] | undefined): FlowType[] {
  const result: FlowType[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  for (const entry of types ?? []) {
    const id = String(entry.id ?? "").trim();
    const name = String(entry.name ?? "").trim();
    if (!id || !name || seenIds.has(id) || seenNames.has(name)) continue;
    seenIds.add(id);
    seenNames.add(name);
    result.push({ id, name });
  }
  return result;
}

function walkItems(model: Idef0Model, visit: (item: IcomItem) => void) {
  for (const node of listDiagramNodes(model)) {
    for (const activity of model.diagrams[node]?.activities ?? []) {
      for (const kind of ICOM_KINDS) {
        for (const item of itemsOf(activity, kind)) visit(item);
      }
    }
  }
}

/** Keep declared IDs, then assign IDs to any type name still stored on a flow. */
export function seedTypeList(model: Idef0Model): Idef0Model {
  const next = cloneModel(model);
  const types = normalizeDeclared(next.types);
  const byId = new Map(types.map((entry) => [entry.id, entry]));
  const byName = new Map(types.map((entry) => [entry.name, entry]));

  const ensureName = (name: string): string => {
    const existing = byName.get(name) ?? byId.get(name);
    if (existing) return existing.id;
    const created = { id: nextTypeId(types), name };
    types.push(created);
    byId.set(created.id, created);
    byName.set(created.name, created);
    return created.id;
  };

  walkItems(next, (item) => {
    const raw = item.type.trim();
    if (!raw) {
      item.type = "";
      return;
    }
    if (byId.has(raw)) {
      item.type = raw;
      return;
    }
    item.type = ensureName(raw);
  });

  next.types = types;
  return next;
}

export function resolveTypeNames(model: Idef0Model): Idef0Model {
  const next = cloneModel(model);
  walkItems(next, (item) => {
    item.type = typeName(model, item.type);
  });
  return next;
}

export function typeInUse(model: Idef0Model, typeId: string): boolean {
  const id = typeId.trim();
  let used = false;
  walkItems(model, (item) => {
    if (item.type.trim() === id) used = true;
  });
  return used;
}

export function addFlowType(model: Idef0Model, name: string): Idef0Model {
  const text = name.trim();
  if (!text) throw new Error("請填寫型態名稱");
  const next = seedTypeList(model);
  if (typeList(next).some((entry) => entry.name === text)) {
    throw new Error("型態名稱已存在");
  }
  next.types = [...typeList(next), { id: nextTypeId(typeList(next)), name: text }];
  return next;
}

export function renameFlowType(model: Idef0Model, typeId: string, name: string): Idef0Model {
  const text = name.trim();
  if (!text) throw new Error("請填寫型態名稱");
  const next = seedTypeList(model);
  const types = typeList(next);
  if (types.some((entry) => entry.name === text && entry.id !== typeId)) {
    throw new Error("型態名稱已存在");
  }
  next.types = types.map((entry) => (entry.id === typeId ? { ...entry, name: text } : entry));
  return next;
}

export function deleteFlowType(model: Idef0Model, typeId: string): Idef0Model {
  const next = seedTypeList(model);
  if (typeInUse(next, typeId)) {
    throw new Error("此型態仍被流程使用");
  }
  next.types = typeList(next).filter((entry) => entry.id !== typeId);
  return next;
}
