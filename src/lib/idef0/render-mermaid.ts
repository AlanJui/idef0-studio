import { itemKey, itemLabel } from "./model";
import { deriveBoundary } from "./verify";
import {
  ICOM_COLOR,
  type Activity,
  type IcomItem,
  type IcomKind,
  type Idef0Model,
} from "./types";

export type MermaidDirection = "TD" | "LR";

function nid(prefix: string, index: number): string {
  return `${prefix}${index}`;
}

function mmd(value: string): string {
  return value.replaceAll('"', "'");
}

export function defaultMermaidDirection(node: string, _activityCount: number): MermaidDirection {
  return node === "A-0" ? "LR" : "TD";
}

function appendLinkStyles(lines: string[], kinds: Array<IcomKind | null>): void {
  kinds.forEach((kind, index) => {
    if (!kind) return;
    lines.push(
      `  linkStyle ${index} stroke:${ICOM_COLOR[kind]},stroke-width:2px,color:${ICOM_COLOR[kind]}`
    );
  });
}

type LinkSink = {
  lines: string[];
  linkKinds: Array<IcomKind | null>;
};

function addLink(sink: LinkSink, line: string, kind: IcomKind | null): void {
  sink.lines.push(line);
  sink.linkKinds.push(kind);
}

function appendCore(
  sink: LinkSink,
  node: string,
  activities: Activity[],
  inputs: IcomItem[],
  outputs: IcomItem[],
  coreDir: "LR" | "TB"
): void {
  const isContext = node === "A-0" || activities.length === 1;
  sink.lines.push('  subgraph core[" "]');
  sink.lines.push(`    direction ${coreDir}`);

  if (isContext) {
    const activity = activities[0];
    const name = activity?.name ?? "";
    inputs.forEach((item, index) => {
      sink.lines.push(`    ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
    });
    sink.lines.push(`    A0["A0 ${mmd(name)}"]`);
    outputs.forEach((item, index) => {
      sink.lines.push(`    ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
    });
    inputs.forEach((_, index) => {
      addLink(sink, `    ${nid("I", index)} --> A0`, "input");
    });
    outputs.forEach((_, index) => {
      addLink(sink, `    A0 --> ${nid("O", index)}`, "output");
    });
  } else {
    const produced = new Map<string, string>();
    inputs.forEach((item, index) => {
      sink.lines.push(`    ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
    });
    for (const child of activities) {
      sink.lines.push(`    ${child.id}["${child.number}. ${mmd(child.name)}"]`);
      for (const output of child.outputs) {
        produced.set(itemKey(output), child.id);
      }
    }
    outputs.forEach((item, index) => {
      sink.lines.push(`    ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
    });
    for (let i = 0; i < activities.length - 1; i += 1) {
      const current = activities[i];
      const next = activities[i + 1];
      addLink(sink, `    ${current.id} ~~~ ${next.id}`, null);
    }

    const inputIndex = new Map(inputs.map((item, index) => [itemKey(item), index]));
    const outputIndex = new Map(outputs.map((item, index) => [itemKey(item), index]));

    for (const child of activities) {
      for (const input of child.inputs) {
        const key = itemKey(input);
        const src = produced.get(key);
        if (src) {
          addLink(sink, `    ${src} -->|"${mmd(itemLabel(input))}"| ${child.id}`, "input");
        } else {
          const index = inputIndex.get(key);
          if (index != null) addLink(sink, `    ${nid("I", index)} --> ${child.id}`, "input");
        }
      }
      for (const control of child.controls) {
        const key = itemKey(control);
        const src = produced.get(key);
        if (src) {
          addLink(sink, `    ${src} -.->|"C ${mmd(itemLabel(control))}"| ${child.id}`, "control");
        }
      }
      for (const output of child.outputs) {
        const index = outputIndex.get(itemKey(output));
        if (index != null) addLink(sink, `    ${child.id} --> ${nid("O", index)}`, "output");
      }
    }
  }

  sink.lines.push("  end");
}

export function renderDiagramMermaid(
  model: Idef0Model,
  node: string,
  direction?: MermaidDirection
): string {
  const diagram = model.diagrams[node];
  const dir = direction ?? defaultMermaidDirection(node, diagram?.activities.length ?? 0);
  if (!diagram) return "flowchart TB\n";

  const isContext = node === "A-0" || diagram.activities.length === 1;
  const activity = diagram.activities[0];
  const derived = isContext ? null : deriveBoundary(diagram.activities);
  const inputs = isContext ? (activity?.inputs ?? []) : (derived?.inputs ?? []);
  const controls = isContext ? (activity?.controls ?? []) : (derived?.controls ?? []);
  const outputs = isContext ? (activity?.outputs ?? []) : (derived?.outputs ?? []);
  const mechanisms = isContext ? (activity?.mechanisms ?? []) : (derived?.mechanisms ?? []);

  const sink: LinkSink = { lines: [], linkKinds: [] };

  if (dir === "TD") {
    sink.lines.push("flowchart LR");
    mechanisms.forEach((item, index) => {
      sink.lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
    });
    appendCore(sink, node, diagram.activities, inputs, outputs, "TB");
    controls.forEach((item, index) => {
      sink.lines.push(`  ${nid("C", index)}["C ${mmd(itemLabel(item))}"]`);
    });
    controls.forEach((_, index) => {
      addLink(sink, `  core ~~~ ${nid("C", index)}`, null);
    });
    mechanisms.forEach((_, index) => {
      addLink(sink, `  ${nid("M", index)} -.-> core`, "mechanism");
    });
    controls.forEach((_, index) => {
      addLink(sink, `  ${nid("C", index)} -.-> core`, "control");
    });
  } else {
    sink.lines.push("flowchart TB");
    controls.forEach((item, index) => {
      sink.lines.push(`  ${nid("C", index)}["C ${mmd(itemLabel(item))}"]`);
    });
    appendCore(sink, node, diagram.activities, inputs, outputs, "LR");
    mechanisms.forEach((item, index) => {
      sink.lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
    });
    mechanisms.forEach((_, index) => {
      addLink(sink, `  core ~~~ ${nid("M", index)}`, null);
    });
    controls.forEach((_, index) => {
      addLink(sink, `  ${nid("C", index)} -.-> core`, "control");
    });
    mechanisms.forEach((_, index) => {
      addLink(sink, `  ${nid("M", index)} -.-> core`, "mechanism");
    });
  }

  appendLinkStyles(sink.lines, sink.linkKinds);
  return `${sink.lines.join("\n")}\n`;
}
