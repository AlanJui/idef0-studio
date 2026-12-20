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

export function defaultMermaidDirection(node: string, activityCount: number): MermaidDirection {
  if (node === "A-0" || activityCount <= 1) return "LR";
  return "TD";
}

function appendLinkStyles(lines: string[], kinds: Array<IcomKind | null>): void {
  kinds.forEach((kind, index) => {
    if (!kind) return;
    lines.push(
      `  linkStyle ${index} stroke:${ICOM_COLOR[kind]},stroke-width:2px,color:${ICOM_COLOR[kind]}`
    );
  });
}

export function renderDiagramMermaid(
  model: Idef0Model,
  node: string,
  direction?: MermaidDirection
): string {
  const diagram = model.diagrams[node];
  const dir = direction ?? defaultMermaidDirection(node, diagram?.activities.length ?? 0);
  if (!diagram) return `flowchart ${dir}\n`;
  const lines = [`flowchart ${dir}`];
  const linkKinds: Array<IcomKind | null> = [];

  const addLink = (line: string, kind: IcomKind | null) => {
    lines.push(line);
    linkKinds.push(kind);
  };

  if (node === "A-0" || diagram.activities.length === 1) {
    const activity = diagram.activities[0];
    activity.inputs.forEach((item, index) => {
      lines.push(`  ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
      addLink(`  ${nid("I", index)} --> A0["A0 ${mmd(activity.name)}"]`, "input");
    });
    if (activity.inputs.length === 0) {
      lines.push(`  A0["A0 ${mmd(activity.name)}"]`);
    }
    activity.controls.forEach((item, index) => {
      lines.push(`  ${nid("C", index)}["C ${mmd(itemLabel(item))}"]`);
      addLink(`  ${nid("C", index)} -.-> A0`, "control");
    });
    activity.outputs.forEach((item, index) => {
      lines.push(`  ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
      addLink(`  A0 --> ${nid("O", index)}`, "output");
    });
    activity.mechanisms.forEach((item, index) => {
      lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
      addLink(`  ${nid("M", index)} -.-> A0`, "mechanism");
    });
    appendLinkStyles(lines, linkKinds);
    return `${lines.join("\n")}\n`;
  }

  const derived = deriveBoundary(diagram.activities);
  const produced = new Map<string, string>();

  lines.push("  subgraph processes[\"作業流程\"]");
  lines.push(`    direction ${dir}`);
  for (const activity of diagram.activities) {
    lines.push(
      `    ${activity.id}["${activity.number}. ${mmd(activity.name)}"]`
    );
    for (const output of activity.outputs) {
      produced.set(itemKey(output), activity.id);
    }
  }
  for (let i = 0; i < diagram.activities.length - 1; i += 1) {
    const current = diagram.activities[i];
    const next = diagram.activities[i + 1];
    addLink(`    ${current.id} ~~~ ${next.id}`, null);
  }
  lines.push("  end");

  derived.inputs.forEach((item, index) => {
    lines.push(`  ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
  });
  derived.controls.forEach((item, index) => {
    lines.push(`  ${nid("C", index)}["C ${mmd(itemLabel(item))}"]`);
  });
  derived.outputs.forEach((item, index) => {
    lines.push(`  ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
  });
  derived.mechanisms.forEach((item, index) => {
    lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
  });

  const inputIndex = new Map(derived.inputs.map((item, index) => [itemKey(item), index]));
  const controlIndex = new Map(derived.controls.map((item, index) => [itemKey(item), index]));
  const outputIndex = new Map(derived.outputs.map((item, index) => [itemKey(item), index]));
  const mechIndex = new Map(derived.mechanisms.map((item, index) => [itemKey(item), index]));

  for (const activity of diagram.activities) {
    for (const input of activity.inputs) {
      const key = itemKey(input);
      const src = produced.get(key);
      if (src) {
        addLink(`  ${src} -->|"${mmd(itemLabel(input))}"| ${activity.id}`, "input");
      } else {
        const index = inputIndex.get(key);
        if (index != null) addLink(`  ${nid("I", index)} --> ${activity.id}`, "input");
      }
    }
    for (const control of activity.controls) {
      const key = itemKey(control);
      const src = produced.get(key);
      if (src) {
        addLink(`  ${src} -.->|"C ${mmd(itemLabel(control))}"| ${activity.id}`, "control");
      } else {
        const index = controlIndex.get(key);
        if (index != null) addLink(`  ${nid("C", index)} -.-> ${activity.id}`, "control");
      }
    }
    for (const mech of activity.mechanisms) {
      const index = mechIndex.get(itemKey(mech));
      if (index != null) addLink(`  ${nid("M", index)} -.-> ${activity.id}`, "mechanism");
    }
    for (const output of activity.outputs) {
      const index = outputIndex.get(itemKey(output));
      if (index != null) addLink(`  ${activity.id} --> ${nid("O", index)}`, "output");
    }
  }

  appendLinkStyles(lines, linkKinds);
  return `${lines.join("\n")}\n`;
}
