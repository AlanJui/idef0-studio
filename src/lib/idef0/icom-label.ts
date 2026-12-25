import { itemKey } from "./model";
import { ICOM_SHORT, type IcomItem, type IcomKind } from "./types";

/** Workbench name text, matching the reference figures' type punctuation. */
export function workbenchItemName(item: IcomItem, kind?: IcomKind): string {
  void kind; // Keep the caller signature while all ICOM kinds share one format.
  const name = item.name.trim();
  const type = item.type.trim();
  if (!name) return type;
  if (!type || type === name) return name;
  return `${name} (${type})`;
}

export function icomCode(
  kind: IcomKind,
  parentItems: IcomItem[],
  item: IcomItem,
): string {
  const letter = ICOM_SHORT[kind];
  if (item.code?.trim()) {
    const coded = parentItems.findIndex(
      (_, index) => `${letter}${index + 1}` === item.code?.trim(),
    );
    if (coded >= 0) return item.code.trim();
  }
  const index = parentItems.findIndex((other) => itemKey(other) === itemKey(item));
  return index < 0 ? `${letter}?` : `${letter}${index + 1}`;
}

/** Boundary label: local code immediately followed by the name, no colon. */
export function boundaryIcomLabel(
  kind: IcomKind,
  parentItems: IcomItem[],
  item: IcomItem,
): string {
  const name = workbenchItemName(item, kind);
  if (!name) return "";
  return `${icomCode(kind, parentItems, item)} ${name}`;
}
