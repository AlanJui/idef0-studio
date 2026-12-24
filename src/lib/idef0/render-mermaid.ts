import { withResolvedIcom } from "./icom-ref";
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

function ownersByKey(
  activities: Activity[],
  pick: (activity: Activity) => IcomItem[]
): Map<string, string[]> {
  const owners = new Map<string, string[]>();
  for (const activity of activities) {
    const seen = new Set<string>();
    for (const item of pick(activity)) {
      const key = itemKey(item);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const list = owners.get(key) ?? [];
      list.push(activity.id);
      owners.set(key, list);
    }
  }
  return owners;
}

function appendContextCore(
  sink: LinkSink,
  activity: Activity | undefined,
  inputs: IcomItem[],
  outputs: IcomItem[],
  coreDir: "LR" | "TB"
): void {
  const name = activity?.name ?? "";
  sink.lines.push('  subgraph core[" "]');
  sink.lines.push(`    direction ${coreDir}`);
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
  sink.lines.push("  end");
}

function appendContextBoundary(
  sink: LinkSink,
  activity: Activity | undefined,
  inputs: IcomItem[],
  outputs: IcomItem[]
): void {
  const name = activity?.name ?? "";
  sink.lines.push('  subgraph row[" "]');
  sink.lines.push("    direction LR");
  inputs.forEach((item, index) => {
    sink.lines.push(`    ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
  });
  sink.lines.push('    subgraph core[" "]');
  sink.lines.push(`      A0["A0 ${mmd(name)}"]`);
  sink.lines.push("    end");
  outputs.forEach((item, index) => {
    sink.lines.push(`    ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
  });
  inputs.forEach((_, index) => {
    addLink(sink, `    ${nid("I", index)} --> A0`, "input");
  });
  outputs.forEach((_, index) => {
    addLink(sink, `    A0 --> ${nid("O", index)}`, "output");
  });
  sink.lines.push("  end");
}

function appendSideNode(
  sink: LinkSink,
  id: string,
  label: string,
  owners: string[],
  kind: IcomKind
): void {
  sink.lines.push(`  subgraph row${id}[" "]`);
  sink.lines.push("    direction LR");
  sink.lines.push(`    ${id}["${label}"]`);
  for (const owner of owners) {
    addLink(sink, `    ${id} -.-> ${owner}`, kind);
  }
  sink.lines.push("  end");
}

function appendActivityFlows(
  sink: LinkSink,
  activities: Activity[],
  inputs: IcomItem[],
  outputs: IcomItem[],
  indent: string
): void {
  const produced = new Map<string, string>();
  for (const child of activities) {
    for (const output of child.outputs) {
      produced.set(itemKey(output), child.id);
    }
  }
  const inputIndex = new Map(inputs.map((item, index) => [itemKey(item), index]));
  const outputIndex = new Map(outputs.map((item, index) => [itemKey(item), index]));

  for (const child of activities) {
    for (const input of child.inputs) {
      const key = itemKey(input);
      const src = produced.get(key);
      if (src) {
        addLink(sink, `${indent}${src} -->|"${mmd(itemLabel(input))}"| ${child.id}`, "input");
      } else {
        const index = inputIndex.get(key);
        if (index != null) addLink(sink, `${indent}${nid("I", index)} --> ${child.id}`, "input");
      }
    }
    for (const control of child.controls) {
      const key = itemKey(control);
      const src = produced.get(key);
      if (src) {
        addLink(
          sink,
          `${indent}${src} -.->|"C ${mmd(itemLabel(control))}"| ${child.id}`,
          "control"
        );
      }
    }
    for (const output of child.outputs) {
      const index = outputIndex.get(itemKey(output));
      if (index != null) addLink(sink, `${indent}${child.id} --> ${nid("O", index)}`, "output");
    }
  }
}

function appendDownwardDecomposition(
  sink: LinkSink,
  activities: Activity[],
  inputs: IcomItem[],
  controls: IcomItem[],
  outputs: IcomItem[],
  mechanisms: IcomItem[]
): void {
  const mechanismOwners = ownersByKey(activities, (activity) => activity.mechanisms);
  const controlOwners = ownersByKey(activities, (activity) => activity.controls);
  const boundaryControls = new Set(controls.map(itemKey).filter(Boolean));
  const sideRows: string[] = [];

  sink.lines.push("flowchart TB");
  sink.lines.push('  subgraph core[" "]');
  sink.lines.push("    direction TB");
  inputs.forEach((item, index) => {
    sink.lines.push(`    ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
  });
  for (const child of activities) {
    sink.lines.push(`    ${child.id}["${child.number}. ${mmd(child.name)}"]`);
  }
  outputs.forEach((item, index) => {
    sink.lines.push(`    ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
  });
  for (let i = 0; i < activities.length - 1; i += 1) {
    addLink(sink, `    ${activities[i].id} ~~~ ${activities[i + 1].id}`, null);
  }
  appendActivityFlows(sink, activities, inputs, outputs, "    ");
  sink.lines.push("  end");

  mechanisms.forEach((item, index) => {
    const key = itemKey(item);
    const id = nid("M", index);
    appendSideNode(
      sink,
      id,
      `M ${mmd(itemLabel(item))}`,
      key ? (mechanismOwners.get(key) ?? []) : [],
      "mechanism"
    );
    sideRows.push(`row${id}`);
  });
  controls.forEach((item, index) => {
    const key = itemKey(item);
    if (!key || !boundaryControls.has(key)) return;
    const id = nid("C", index);
    appendSideNode(
      sink,
      id,
      `C ${mmd(itemLabel(item))}`,
      controlOwners.get(key) ?? [],
      "control"
    );
    sideRows.push(`row${id}`);
  });
  for (const row of sideRows) {
    sink.lines.push(`  style ${row} fill:none,stroke:none`);
  }
}

function appendSidewaysDecomposition(
  sink: LinkSink,
  activities: Activity[],
  inputs: IcomItem[],
  controls: IcomItem[],
  outputs: IcomItem[],
  mechanisms: IcomItem[]
): void {
  const mechanismOwners = ownersByKey(activities, (activity) => activity.mechanisms);
  const controlOwners = ownersByKey(activities, (activity) => activity.controls);
  const boundaryControls = new Set(controls.map(itemKey).filter(Boolean));

  sink.lines.push("flowchart TB");
  controls.forEach((item, index) => {
    sink.lines.push(`  ${nid("C", index)}["C ${mmd(itemLabel(item))}"]`);
  });
  sink.lines.push('  subgraph core[" "]');
  sink.lines.push("    direction LR");
  inputs.forEach((item, index) => {
    sink.lines.push(`    ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
  });
  for (const child of activities) {
    sink.lines.push(`    ${child.id}["${child.number}. ${mmd(child.name)}"]`);
  }
  outputs.forEach((item, index) => {
    sink.lines.push(`    ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
  });
  appendActivityFlows(sink, activities, inputs, outputs, "    ");
  sink.lines.push("  end");
  mechanisms.forEach((item, index) => {
    sink.lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
  });
  mechanisms.forEach((item, index) => {
    const key = itemKey(item);
    for (const owner of mechanismOwners.get(key) ?? []) {
      addLink(sink, `  ${nid("M", index)} -.-> ${owner}`, "mechanism");
    }
  });
  controls.forEach((item, index) => {
    const key = itemKey(item);
    if (!boundaryControls.has(key)) return;
    for (const owner of controlOwners.get(key) ?? []) {
      addLink(sink, `  ${nid("C", index)} -.-> ${owner}`, "control");
    }
  });
}

export function renderDiagramMermaid(
  model: Idef0Model,
  node: string,
  direction?: MermaidDirection
): string {
  model = withResolvedIcom(model);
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

  if (isContext) {
    if (dir === "TD") {
      sink.lines.push("flowchart LR");
      mechanisms.forEach((item, index) => {
        sink.lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
      });
      appendContextCore(sink, activity, inputs, outputs, "TB");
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
      appendContextBoundary(sink, activity, inputs, outputs);
      mechanisms.forEach((item, index) => {
        sink.lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
      });
      mechanisms.forEach((_, index) => {
        addLink(sink, `  row ~~~ ${nid("M", index)}`, null);
      });
      controls.forEach((_, index) => {
        addLink(sink, `  ${nid("C", index)} -.-> row`, "control");
      });
      mechanisms.forEach((_, index) => {
        addLink(sink, `  ${nid("M", index)} -.-> row`, "mechanism");
      });
      sink.lines.push("  style row fill:none,stroke:none");
    }
  } else if (dir === "TD") {
    appendDownwardDecomposition(
      sink,
      diagram.activities,
      inputs,
      controls,
      outputs,
      mechanisms
    );
  } else {
    appendSidewaysDecomposition(
      sink,
      diagram.activities,
      inputs,
      controls,
      outputs,
      mechanisms
    );
  }

  appendLinkStyles(sink.lines, sink.linkKinds);
  return `${sink.lines.join("\n")}\n`;
}
