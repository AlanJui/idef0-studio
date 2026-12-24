import { parentForDiagram } from "./analyze";
import { workbenchItemName } from "./icom-label";
import { icomCodeAt, parseIcomCode } from "./icom-ref";
import { itemsOf } from "./model";
import {
  ICOM_SHORT,
  type Activity,
  type IcomItem,
  type IcomKind,
  type Idef0Model,
} from "./types";

const ICOM_KINDS: IcomKind[] = ["input", "control", "output", "mechanism"];

export function tunnelCode(node: string, kind: IcomKind, serial: number): string {
  return `${node}.${ICOM_SHORT[kind]}${serial}`;
}

export function branchCode(parentCode: string, serial: number): string {
  return `${parentCode}.${serial}`;
}

export function tunnelLabel(code: string, item: IcomItem, kind: IcomKind): string {
  const name = workbenchItemName(item, kind);
  const body = name ? `${code} ${name}` : code;
  return `(${body})`;
}

export function branchLabel(code: string, item: IcomItem, kind: IcomKind): string {
  const name = workbenchItemName(item, kind);
  return name ? `${code} ${name}` : code;
}

function localKey(kind: IcomKind, item: IcomItem): string {
  return `${kind}:${item.name.trim()}`;
}

/** Diagram-level tunnel codes such as A1.M1, assigned in activity order. */
export function assignTunnelCodes(
  diagram: { activities: Activity[] } | undefined,
  node: string,
): Map<string, string> {
  const codes = new Map<string, string>();
  if (!diagram) return codes;
  const serial: Record<IcomKind, number> = {
    input: 0,
    control: 0,
    output: 0,
    mechanism: 0,
  };
  for (const activity of diagram.activities) {
    for (const kind of ICOM_KINDS) {
      for (const item of itemsOf(activity, kind)) {
        if (!item.local || !item.name.trim()) continue;
        const key = localKey(kind, item);
        if (codes.has(key)) continue;
        serial[kind] += 1;
        codes.set(key, tunnelCode(node, kind, serial[kind]));
      }
    }
  }
  return codes;
}

export function tunnelCodeFor(
  codes: Map<string, string>,
  kind: IcomKind,
  item: IcomItem,
): string | undefined {
  return codes.get(localKey(kind, item));
}

/** Branch codes such as M1.1, assigned in activity order for each parent ICOM. */
export function assignBranchCodes(
  diagram: { activities: Activity[] } | undefined,
): Map<string, string> {
  const codes = new Map<string, string>();
  if (!diagram) return codes;
  const serial = new Map<string, number>();
  for (const activity of diagram.activities) {
    for (const kind of ICOM_KINDS) {
      for (const item of itemsOf(activity, kind)) {
        const parent = item.branch?.trim();
        if (!parent || !item.name.trim()) continue;
        const key = `${parent}:${item.name.trim()}`;
        if (codes.has(key)) continue;
        const next = (serial.get(parent) ?? 0) + 1;
        serial.set(parent, next);
        codes.set(key, branchCode(parent, next));
      }
    }
  }
  return codes;
}

export function branchCodeFor(
  codes: Map<string, string>,
  item: IcomItem,
): string | undefined {
  const parent = item.branch?.trim();
  if (!parent) return undefined;
  return codes.get(`${parent}:${item.name.trim()}`);
}

export function parentItemsFor(
  model: Idef0Model,
  node: string,
  kind: IcomKind,
): IcomItem[] {
  const parent = parentForDiagram(model, node);
  if (!parent) return [];
  return itemsOf(parent, kind);
}

export function parentCodeOptions(
  model: Idef0Model,
  node: string,
  kind: IcomKind,
): { code: string; label: string }[] {
  return parentItemsFor(model, node, kind).flatMap((item, index) => {
    if (!item.name.trim()) return [];
    const code = icomCodeAt(kind, index);
    const name = workbenchItemName(item, kind);
    return [{ code, label: name ? `${code} ${name}` : code }];
  });
}

export function branchParentItem(
  model: Idef0Model,
  node: string,
  kind: IcomKind,
  item: IcomItem,
): IcomItem | undefined {
  const parsed = parseIcomCode(item.branch ?? "");
  if (!parsed || parsed.kind !== kind) return undefined;
  return parentItemsFor(model, node, kind)[parsed.index];
}
