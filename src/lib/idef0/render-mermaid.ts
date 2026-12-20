import { itemKey, itemLabel } from "./model";
import { deriveBoundary } from "./verify";
import { ICOM_COLOR, type IcomKind, type Idef0Model } from "./types";

export type MermaidDirection = "TD" | "LR";

function nid(prefix: string, index: number): string {
  return `${prefix}${index}`;
}

function mmd(value: string): string {
  return value.replaceAll('"', "'");
}

export function defaultMermaidDirection(_node: string, _activityCount: number): MermaidDirection {
  return "LR";
}

function appendLinkStyles(lines: string[], kinds: Array<IcomKind | null>): void {
  kinds.forEach((kind, index) => {
    if (!kind) return;
    lines.push(
      `  linkStyle ${index} stroke:${ICOM_COLOR[kind]},stroke-width:2px,color:${ICOM_COLOR[kind]}`
    );
  });
}

function coreDirection(direction: MermaidDirection): "TD" | "LR" {
  return direction === "TD" ? "TD" : "LR";
}

export function renderDiagramMermaid(
  model: Idef0Model,
  node: string,
  direction?: MermaidDirection
): string {
  const diagram = model.diagrams[node];
  const dir = direction ?? defaultMermaidDirection(node, diagram?.activities.length ?? 0);
  if (!diagram) return "flowchart TB\n";

  const lines = ["flowchart TB"];
  const linkKinds: Array<IcomKind | null> = [];
  const addLink = (line: string, kind: IcomKind | null) => {
    lines.push(line);
    linkKinds.push(kind);
  };

  const isContext = node === "A-0" || diagram.activities.length === 1;
  const activity = diagram.activities[0];
  const derived = isContext ? null : deriveBoundary(diagram.activities);
  const inputs = isContext ? (activity?.inputs ?? []) : (derived?.inputs ?? []);
  const controls = isContext ? (activity?.controls ?? []) : (derived?.controls ?? []);
  const outputs = isContext ? (activity?.outputs ?? []) : (derived?.outputs ?? []);
  const mechanisms = isContext ? (activity?.mechanisms ?? []) : (derived?.mechanisms ?? []);

  controls.forEach((item, index) => {
    lines.push(`  ${nid("C", index)}["C ${mmd(itemLabel(item))}"]`);
  });

  lines.push('  subgraph core[" "]');
  lines.push(`    direction ${coreDirection(dir)}`);

  if (isContext) {
    const name = activity?.name ?? "";
    inputs.forEach((item, index) => {
      lines.push(`    ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
    });
    lines.push(`    A0["A0 ${mmd(name)}"]`);
    outputs.forEach((item, index) => {
      lines.push(`    ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
    });
    inputs.forEach((_, index) => {
      addLink(`    ${nid("I", index)} --> A0`, "input");
    });
    outputs.forEach((_, index) => {
      addLink(`    A0 --> ${nid("O", index)}`, "output");
    });
  } else {
    const produced = new Map<string, string>();
    inputs.forEach((item, index) => {
      lines.push(`    ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
    });
    for (const child of diagram.activities) {
      lines.push(`    ${child.id}["${child.number}. ${mmd(child.name)}"]`);
      for (const output of child.outputs) {
        produced.set(itemKey(output), child.id);
      }
    }
    outputs.forEach((item, index) => {
      lines.push(`    ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
    });
    for (let i = 0; i < diagram.activities.length - 1; i += 1) {
      const current = diagram.activities[i];
      const next = diagram.activities[i + 1];
      addLink(`    ${current.id} ~~~ ${next.id}`, null);
    }

    const inputIndex = new Map(inputs.map((item, index) => [itemKey(item), index]));
    const outputIndex = new Map(outputs.map((item, index) => [itemKey(item), index]));

    for (const child of diagram.activities) {
      for (const input of child.inputs) {
        const key = itemKey(input);
        const src = produced.get(key);
        if (src) {
          addLink(`    ${src} -->|"${mmd(itemLabel(input))}"| ${child.id}`, "input");
        } else {
          const index = inputIndex.get(key);
          if (index != null) addLink(`    ${nid("I", index)} --> ${child.id}`, "input");
        }
      }
      for (const control of child.controls) {
        const key = itemKey(control);
        const src = produced.get(key);
        if (src) {
          addLink(`    ${src} -.->|"C ${mmd(itemLabel(control))}"| ${child.id}`, "control");
        }
      }
      for (const output of child.outputs) {
        const index = outputIndex.get(itemKey(output));
        if (index != null) addLink(`    ${child.id} --> ${nid("O", index)}`, "output");
      }
    }
  }

  lines.push("  end");

  mechanisms.forEach((item, index) => {
    lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
  });
  mechanisms.forEach((_, index) => {
    addLink(`  core ~~~ ${nid("M", index)}`, null);
  });
  controls.forEach((_, index) => {
    addLink(`  ${nid("C", index)} -.-> core`, "control");
  });
  mechanisms.forEach((_, index) => {
    addLink(`  ${nid("M", index)} -.-> core`, "mechanism");
  });

  appendLinkStyles(lines, linkKinds);
  return `${lines.join("\n")}\n`;
}
