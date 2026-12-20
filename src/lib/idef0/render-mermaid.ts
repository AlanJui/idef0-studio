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

function localKeys(
  activity: Activity,
  pick: (activity: Activity) => IcomItem[],
  owners: Map<string, string[]>,
  allowed?: Set<string>
): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const item of pick(activity)) {
    const key = itemKey(item);
    if (!key || seen.has(key)) continue;
    if (allowed && !allowed.has(key)) continue;
    if ((owners.get(key) ?? []).length !== 1) continue;
    seen.add(key);
    keys.push(key);
  }
  return keys;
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
  const mechanismIndex = new Map(mechanisms.map((item, index) => [itemKey(item), index]));
  const controlIndex = new Map(controls.map((item, index) => [itemKey(item), index]));
  const mechanismOwners = ownersByKey(activities, (activity) => activity.mechanisms);
  const controlOwners = ownersByKey(activities, (activity) => activity.controls);
  const boundaryControls = new Set(controls.map(itemKey).filter(Boolean));
  const placedMechanisms = new Set<string>();
  const placedControls = new Set<string>();

  sink.lines.push("flowchart TB");
  inputs.forEach((item, index) => {
    sink.lines.push(`  ${nid("I", index)}["I ${mmd(itemLabel(item))}"]`);
  });

  for (const child of activities) {
    const localMechanisms = localKeys(
      child,
      (activity) => activity.mechanisms,
      mechanismOwners
    );
    const localControls = localKeys(
      child,
      (activity) => activity.controls,
      controlOwners,
      boundaryControls
    );
    const activityLine = `    ${child.id}["${child.number}. ${mmd(child.name)}"]`;
    if (localMechanisms.length === 0 && localControls.length === 0) {
      sink.lines.push(`  ${child.id}["${child.number}. ${mmd(child.name)}"]`);
      continue;
    }

    sink.lines.push(`  subgraph row${child.id}[" "]`);
    sink.lines.push("    direction LR");
    for (const key of localMechanisms) {
      const index = mechanismIndex.get(key);
      if (index == null) continue;
      sink.lines.push(`    ${nid("M", index)}["M ${mmd(itemLabel(mechanisms[index]))}"]`);
      placedMechanisms.add(key);
    }
    sink.lines.push(activityLine);
    for (const key of localControls) {
      const index = controlIndex.get(key);
      if (index == null) continue;
      sink.lines.push(`    ${nid("C", index)}["C ${mmd(itemLabel(controls[index]))}"]`);
      placedControls.add(key);
    }
    for (const key of localMechanisms) {
      const index = mechanismIndex.get(key);
      if (index == null) continue;
      addLink(sink, `    ${nid("M", index)} -.-> ${child.id}`, "mechanism");
    }
    for (const key of localControls) {
      const index = controlIndex.get(key);
      if (index == null) continue;
      addLink(sink, `    ${nid("C", index)} -.-> ${child.id}`, "control");
    }
    sink.lines.push("  end");
  }

  outputs.forEach((item, index) => {
    sink.lines.push(`  ${nid("O", index)}["O ${mmd(itemLabel(item))}"]`);
  });

  for (let i = 0; i < activities.length - 1; i += 1) {
    addLink(sink, `  ${activities[i].id} ~~~ ${activities[i + 1].id}`, null);
  }
  appendActivityFlows(sink, activities, inputs, outputs, "  ");

  mechanisms.forEach((item, index) => {
    const key = itemKey(item);
    if (!key || placedMechanisms.has(key)) return;
    sink.lines.push(`  ${nid("M", index)}["M ${mmd(itemLabel(item))}"]`);
    for (const owner of mechanismOwners.get(key) ?? []) {
      addLink(sink, `  ${nid("M", index)} -.-> ${owner}`, "mechanism");
    }
  });
  controls.forEach((item, index) => {
    const key = itemKey(item);
    if (!key || placedControls.has(key)) return;
    sink.lines.push(`  ${nid("C", index)}["C ${mmd(itemLabel(item))}"]`);
    for (const owner of controlOwners.get(key) ?? []) {
      addLink(sink, `  ${nid("C", index)} -.-> ${owner}`, "control");
    }
  });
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
      appendContextCore(sink, activity, inputs, outputs, "LR");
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
