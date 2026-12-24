import { parentForDiagram } from "./analyze";
import { boundaryIcomLabel, workbenchItemName } from "./icom-label";
import {
  internalOutputCode,
  isInternalOutputCode,
  withResolvedIcom,
} from "./icom-ref";
import { parentDiagramNode } from "./model";
import { ICOM_SHORT, type IcomItem, type IcomKind, type Idef0Model } from "./types";

export type IcomPickerOption = {
  diagram: string;
  code: string;
  label: string;
  item: IcomItem;
};

function itemsOf(activity: { inputs: IcomItem[]; outputs: IcomItem[]; controls: IcomItem[]; mechanisms: IcomItem[] }, kind: IcomKind): IcomItem[] {
  if (kind === "input") return activity.inputs;
  if (kind === "output") return activity.outputs;
  if (kind === "control") return activity.controls;
  return activity.mechanisms;
}

/** Diagrams from the current node up through A-0. */
export function diagramAndAncestors(node: string): string[] {
  const nodes = [node];
  let current = node;
  while (current !== "A-0") {
    const parent = parentDiagramNode(current);
    if (!parent || nodes.includes(parent)) break;
    nodes.push(parent);
    current = parent;
  }
  return nodes;
}

export function boundaryItemsForDiagram(
  model: Idef0Model,
  node: string,
  kind: IcomKind,
): IcomItem[] {
  const parent = parentForDiagram(model, node);
  if (!parent) return [];
  return itemsOf(parent, kind).filter((item) => item.name.trim());
}

function boundaryGroup(diagram: string): string {
  if (diagram === "A-0") return "A-0";
  return parentDiagramNode(diagram) ?? diagram;
}

/** Numbered flows: same-layer outputs on this diagram, then parent boundary ICOM. */
export function icomPickerOptions(
  model: Idef0Model,
  node: string,
  kind: IcomKind,
  excludeActivityId?: string,
): IcomPickerOption[] {
  const resolved = withResolvedIcom(model);
  const options: IcomPickerOption[] = [];

  if (node !== "A-0" && (kind === "input" || kind === "control")) {
    const diagram = resolved.diagrams[node];
    const parentOutputs = boundaryItemsForDiagram(resolved, node, "output");
    for (const activity of diagram?.activities ?? []) {
      if (activity.id === excludeActivityId) continue;
      activity.outputs.forEach((item, index) => {
        if (!item.name.trim()) return;
        if (parentOutputs.some((parent) => parent.name.trim() === item.name.trim())) {
          return;
        }
        const code = internalOutputCode(activity.id, index);
        const name = workbenchItemName(item, "output");
        options.push({
          diagram: node,
          code,
          label: name ? `${code} ${name}` : code,
          item: { name: item.name, type: item.type },
        });
      });
    }
  }

  const seen = new Set(options.map((option) => `${option.diagram}:${option.code}:${option.label}`));
  for (const diagram of diagramAndAncestors(node)) {
    const items = boundaryItemsForDiagram(resolved, diagram, kind);
    items.forEach((item, index) => {
      const option = {
        diagram: boundaryGroup(diagram),
        code: `${ICOM_SHORT[kind]}${index + 1}`,
        label: boundaryIcomLabel(kind, items, item),
        item,
      };
      const key = `${option.diagram}:${option.code}:${option.label}`;
      if (seen.has(key)) return;
      seen.add(key);
      options.push(option);
    });
  }
  return options;
}

function sameItem(left: IcomItem, right: IcomItem): boolean {
  return left.name.trim() === right.name.trim() && left.type.trim() === right.type.trim();
}

function resolveLine(
  line: string,
  kind: IcomKind,
  options: IcomPickerOption[],
): IcomItem {
  const exact = options.find((option) => option.label === line);
  if (exact) return { name: exact.item.name, type: exact.item.type };

  const letter = ICOM_SHORT[kind];
  const coded = line.match(new RegExp(`^${letter}\\d+\\s+(.+)$`));
  const internal = line.match(/^(A\d+\.O\d+)(?:\s+(.+))?$/);
  const body = coded?.[1]?.trim() || internal?.[2]?.trim() || line;
  if (internal && isInternalOutputCode(internal[1]!)) {
    const matched = options.find((option) => option.code === internal[1]);
    if (matched) return { name: matched.item.name, type: matched.item.type };
  }
  const named = options.find(
    (option) =>
      option.label === body ||
      workbenchItemName(option.item, kind) === body ||
      option.item.name.trim() === body,
  );
  if (named) return { name: named.item.name, type: named.item.type };

  const [name, ...rest] = body.split("|");
  return { name: name.trim(), type: rest.join("|").trim() };
}

/** Parse an I/C/O/M field. Numbered picks resolve back to the stored flow. */
export function parseIcomField(
  text: string,
  kind: IcomKind,
  options: IcomPickerOption[] = [],
): IcomItem[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => resolveLine(line, kind, options))
    .filter((item) => item.name);
}

export function insertIcomFlow(
  text: string,
  kind: IcomKind,
  option: IcomPickerOption,
  options: IcomPickerOption[],
): string {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const index = lines.findIndex((line) => {
    const parsed = parseIcomField(line, kind, options)[0];
    return parsed ? sameItem(parsed, option.item) : false;
  });
  if (index >= 0) {
    lines[index] = option.label;
    return lines.join("\n");
  }
  return lines.length ? `${lines.join("\n")}\n${option.label}` : option.label;
}

export function kindFromField(field: string): IcomKind | null {
  if (field === "inputs") return "input";
  if (field === "outputs") return "output";
  if (field === "controls") return "control";
  if (field === "mechanisms") return "mechanism";
  return null;
}
