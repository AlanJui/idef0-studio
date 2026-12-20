import { itemKey, itemLabel } from "./model";
import { deriveBoundary } from "./verify";
import type { Idef0Model } from "./types";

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

export function renderDiagramMermaid(
  model: Idef0Model,
  node: string,
  direction?: MermaidDirection
): string {
  const diagram = model.diagrams[node];
  const dir = direction ?? defaultMermaidDirection(node, diagram?.activities.length ?? 0);
  if (!diagram) return `flowchart ${dir}\n`;
  const lines = [`flowchart ${dir}`];

  if (node === "A-0" || diagram.activities.length === 1) {
    const activity = diagram.activities[0];
    activity.inputs.forEach((item, index) => {
      lines.push(`  ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
      lines.push(`  ${nid("I", index)} --> A0["A0 ${mmd(activity.name)}"]`);
    });
    if (activity.inputs.length === 0) {
      lines.push(`  A0["A0 ${mmd(activity.name)}"]`);
    }
    activity.controls.forEach((item, index) => {
      lines.push(`  ${nid("C", index)}["C ${mmd(itemLabel(item))}"]`);
      lines.push(`  ${nid("C", index)} -.-> A0`);
    });
    activity.outputs.forEach((item, index) => {
      lines.push(`  ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
      lines.push(`  A0 --> ${nid("O", index)}`);
    });
    activity.mechanisms.forEach((item, index) => {
      lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
      lines.push(`  ${nid("M", index)} -.-> A0`);
    });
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
    lines.push(`    ${current.id} ~~~ ${next.id}`);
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
        lines.push(`  ${src} -->|"${mmd(itemLabel(input))}"| ${activity.id}`);
      } else {
        const index = inputIndex.get(key);
        if (index != null) lines.push(`  ${nid("I", index)} --> ${activity.id}`);
      }
    }
    for (const control of activity.controls) {
      const key = itemKey(control);
      const src = produced.get(key);
      if (src) {
        lines.push(`  ${src} -.->|"C ${mmd(itemLabel(control))}"| ${activity.id}`);
      } else {
        const index = controlIndex.get(key);
        if (index != null) lines.push(`  ${nid("C", index)} -.-> ${activity.id}`);
      }
    }
    for (const mech of activity.mechanisms) {
      const index = mechIndex.get(itemKey(mech));
      if (index != null) lines.push(`  ${nid("M", index)} -.-> ${activity.id}`);
    }
    for (const output of activity.outputs) {
      const index = outputIndex.get(itemKey(output));
      if (index != null) lines.push(`  ${activity.id} --> ${nid("O", index)}`);
    }
  }

  return `${lines.join("\n")}\n`;
}
