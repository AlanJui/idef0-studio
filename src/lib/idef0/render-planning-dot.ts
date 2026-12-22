import { withResolvedIcom } from "./icom-ref";
import { itemKey, itemLabel } from "./model";
import { deriveBoundary } from "./verify";
import type { Activity, IcomItem, Idef0Model } from "./types";

const FONT =
  "Microsoft JhengHei, PingFang TC, Noto Sans TC, Noto Sans CJK TC, sans-serif";
const FLOW_COLOR = "#3b82f6";
const CONTROL_COLOR = "#d97706";
const MECHANISM_COLOR = "#22c55e";
const INPUT_FONT = "#0369a1";
const MECHANISM_FONT = "#15803d";
const CONTROL_FONT = "#b45309";

function html(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function quoted(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n")}"`;
}

function graphId(node: string): string {
  if (node === "A-0") return "A_Minus_0";
  return node.replaceAll(/[^A-Za-z0-9_]/g, "_");
}

function activityName(activity: Activity | undefined): string {
  const name = activity?.name.trim() ?? "";
  return name || "未命名";
}

function flowLabel(prefix: "I" | "C" | "O" | "M", item: IcomItem): string {
  const name = item.name.trim();
  const type = item.type.trim();
  if (name && type) return `${prefix}: ${name}\n（${type}）`;
  const text = name || type || "未命名";
  return `${prefix}: ${text}`;
}

function presentItems(items: IcomItem[]): IcomItem[] {
  return items.filter((item) => itemLabel(item));
}

function activityBoxLabel(
  activity: Activity,
  options: {
    width: number;
    height: number;
    titleSize: number;
    idSize: number;
    topPorts: string[];
    bottomPorts: string[];
    leftPorts: string[];
    rightPorts: string[];
  }
): string {
  const { width, height, titleSize, idSize } = options;
  const side = Math.max(36, Math.round(width * 0.14));
  const mid = width - side * 2;
  const titleHeight = Math.max(34, height - 42);
  const rows: string[] = [
    `<TABLE BORDER="0" CELLBORDER="0" CELLSPACING="0" CELLPADDING="0" WIDTH="${width}" HEIGHT="${height}">`,
  ];

  if (options.topPorts.length > 0) {
    const portWidth = Math.floor(width / options.topPorts.length);
    rows.push(`<TR><TD COLSPAN="3" HEIGHT="18"><TABLE BORDER="0" CELLBORDER="0" CELLSPACING="0" CELLPADDING="0" WIDTH="${width}"><TR>`);
    for (const port of options.topPorts) {
      rows.push(`<TD PORT="${port}" WIDTH="${portWidth}" HEIGHT="18"></TD>`);
    }
    rows.push("</TR></TABLE></TD></TR>");
  } else {
    rows.push(
      `<TR><TD WIDTH="${side}" HEIGHT="16"></TD><TD WIDTH="${mid}"></TD><TD WIDTH="${side}"></TD></TR>`
    );
  }

  const leftPort = options.leftPorts[0];
  const rightPort = options.rightPorts[0];
  rows.push("<TR>");
  rows.push(
    leftPort
      ? `<TD PORT="${leftPort}" HEIGHT="${titleHeight}"></TD>`
      : `<TD HEIGHT="${titleHeight}"></TD>`
  );
  rows.push(
    `<TD ALIGN="CENTER" VALIGN="MIDDLE"><FONT POINT-SIZE="${titleSize}"><B>${html(activityName(activity))}</B></FONT></TD>`
  );
  rows.push(rightPort ? `<TD PORT="${rightPort}"></TD>` : "<TD></TD>");
  rows.push("</TR>");

  if (options.leftPorts.length > 1 || options.rightPorts.length > 1) {
    const extra = Math.max(options.leftPorts.length, options.rightPorts.length);
    for (let index = 1; index < extra; index += 1) {
      const left = options.leftPorts[index];
      const right = options.rightPorts[index];
      rows.push("<TR>");
      rows.push(left ? `<TD PORT="${left}" HEIGHT="16"></TD>` : `<TD HEIGHT="16"></TD>`);
      rows.push("<TD></TD>");
      rows.push(right ? `<TD PORT="${right}"></TD>` : "<TD></TD>");
      rows.push("</TR>");
    }
  }

  if (options.bottomPorts.length > 0) {
    const idWidth = 48;
    const portWidth = Math.max(
      36,
      Math.floor((width - idWidth) / options.bottomPorts.length)
    );
    rows.push(
      `<TR><TD COLSPAN="3" HEIGHT="26" VALIGN="BOTTOM"><TABLE BORDER="0" CELLBORDER="0" CELLSPACING="0" CELLPADDING="0" WIDTH="${width}" HEIGHT="26"><TR>`
    );
    for (const port of options.bottomPorts) {
      rows.push(`<TD PORT="${port}" WIDTH="${portWidth}" HEIGHT="26"></TD>`);
    }
    rows.push(
      `<TD WIDTH="${idWidth}" ALIGN="RIGHT" VALIGN="BOTTOM" CELLPADDING="4"><FONT POINT-SIZE="${idSize}" COLOR="#3b82f6"><B>${html(activity.id)}　</B></FONT></TD>`
    );
    rows.push("</TR></TABLE></TD></TR>");
  } else {
    rows.push(
      `<TR><TD COLSPAN="3" HEIGHT="18" ALIGN="RIGHT" VALIGN="BOTTOM"><FONT POINT-SIZE="${idSize}" COLOR="#3b82f6"><B>${html(activity.id)}　</B></FONT></TD></TR>`
    );
  }

  rows.push("</TABLE>");
  return rows.join("");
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

function appendHeader(lines: string[], node: string, ranksep: string, nodesep: string, splines: string): void {
  lines.push(`digraph ${graphId(node)} {`);
  lines.push(`    rankdir=TB;`);
  lines.push(`    splines=${splines};`);
  lines.push(`    nodesep=${nodesep};`);
  lines.push(`    ranksep=${ranksep};`);
  lines.push('    bgcolor="transparent";');
  lines.push(`    fontname="${FONT}";`);
  lines.push("    node [");
  lines.push(`        fontname="${FONT}"`);
  lines.push("    ];");
  lines.push("    edge [");
  lines.push(`        fontname="${FONT}",`);
  lines.push("        penwidth=1.8");
  lines.push("    ];");
}

function renderContextDot(node: string, activity: Activity): string {
  const inputs = presentItems(activity.inputs);
  const controls = presentItems(activity.controls);
  const outputs = presentItems(activity.outputs);
  const mechanisms = presentItems(activity.mechanisms);
  const leftPorts = inputs.length > 1 ? inputs.map((_, index) => `l${index}`) : [];
  const rightPorts = outputs.length > 1 ? outputs.map((_, index) => `r${index}`) : [];
  const topPorts = controls.map((_, index) => `c${index}`);
  const bottomPorts = mechanisms.map((_, index) => `p${index}`);
  const lines: string[] = [];

  appendHeader(lines, node, "0.85", "0.45", "polyline");
  lines.push("");
  lines.push(`    ${activity.id} [`);
  lines.push("        shape=box,");
  lines.push('        style="rounded,filled",');
  lines.push('        fillcolor="#eef5ff",');
  lines.push('        color="#60a5fa",');
  lines.push("        penwidth=2.0,");
  lines.push('        fontcolor="#1e3a8a",');
  lines.push("        margin=0,");
  lines.push("        label=<");
  lines.push(
    `            ${activityBoxLabel(activity, {
      width: 320,
      height: controls.length > 0 ? 112 : 96,
      titleSize: 15,
      idSize: 12,
      topPorts,
      bottomPorts,
      leftPorts,
      rightPorts,
    })}`
  );
  lines.push("        >");
  lines.push("    ];");
  lines.push("");

  if (controls.length > 0) {
    lines.push("    node [");
    lines.push("        shape=plaintext,");
    lines.push("        fontsize=12.5,");
    lines.push(`        fontcolor="${CONTROL_FONT}",`);
    lines.push('        margin="0.08,0.04"');
    lines.push("    ];");
    controls.forEach((item, index) => {
      lines.push(`    C${index} [label=${quoted(flowLabel("C", item))}];`);
    });
    lines.push("");
  }

  lines.push("    node [");
  lines.push("        shape=plaintext,");
  lines.push("        fontsize=12.5,");
  lines.push(`        fontcolor="${INPUT_FONT}",`);
  lines.push('        margin="0.08,0.04"');
  lines.push("    ];");
  inputs.forEach((item, index) => {
    lines.push(`    I${index} [label=${quoted(flowLabel("I", item))}];`);
  });
  outputs.forEach((item, index) => {
    lines.push(`    O${index} [label=${quoted(flowLabel("O", item))}];`);
  });
  lines.push("");

  if (mechanisms.length > 0) {
    lines.push("    node [");
    lines.push("        shape=plaintext,");
    lines.push("        fontsize=12,");
    lines.push(`        fontcolor="${MECHANISM_FONT}",`);
    lines.push('        margin="0.06,0.04"');
    lines.push("    ];");
    mechanisms.forEach((item, index) => {
      lines.push(`    M${index} [label=${quoted(flowLabel("M", item))}];`);
    });
    lines.push("");
  }

  if (controls.length > 0) {
    lines.push(`    { rank=same; ${controls.map((_, index) => `C${index}`).join("; ")}; }`);
    if (controls.length > 1) {
      lines.push(
        `    ${controls.map((_, index) => `C${index}`).join(" -> ")} [style=invis];`
      );
    }
    controls.forEach((_, index) => {
      lines.push(
        `    C${index}:s -> ${activity.id}:c${index}:n [style=dashed, color="${CONTROL_COLOR}", penwidth=1.6];`
      );
    });
    lines.push("");
  }

  const rankNodes = [
    ...inputs.map((_, index) => `I${index}`),
    activity.id,
    ...outputs.map((_, index) => `O${index}`),
  ];
  if (inputs.length <= 1 && outputs.length <= 1) {
    lines.push(`    { rank=same; ${rankNodes.join("; ")}; }`);
  } else {
    const anchor = inputs.length > 0 ? `I${Math.floor((inputs.length - 1) / 2)}` : activity.id;
    lines.push(`    { rank=same; ${anchor}; ${activity.id}; ${outputs.length === 1 ? "O0" : outputs.length > 0 ? `O${Math.floor((outputs.length - 1) / 2)}` : ""}; }`.replace("; ;", ";"));
    if (inputs.length > 1) {
      lines.push(`    ${inputs.map((_, index) => `I${index}`).join(" -> ")} [style=invis];`);
    }
    if (outputs.length > 1) {
      lines.push(`    ${outputs.map((_, index) => `O${index}`).join(" -> ")} [style=invis];`);
    }
  }

  inputs.forEach((_, index) => {
    const target = leftPorts[index] ? `${activity.id}:${leftPorts[index]}:w` : `${activity.id}:w`;
    lines.push(`    I${index}:e -> ${target} [color="${FLOW_COLOR}"];`);
  });
  outputs.forEach((_, index) => {
    const source = rightPorts[index] ? `${activity.id}:${rightPorts[index]}:e` : `${activity.id}:e`;
    lines.push(`    ${source} -> O${index}:w [color="${FLOW_COLOR}"];`);
  });
  lines.push("");

  if (mechanisms.length > 0) {
    lines.push(`    { rank=same; ${mechanisms.map((_, index) => `M${index}`).join("; ")}; }`);
    if (mechanisms.length > 1) {
      lines.push(
        `    ${mechanisms.map((_, index) => `M${index}`).join(" -> ")} [style=invis];`
      );
    }
    lines.push("    edge [");
    lines.push("        dir=back,");
    lines.push("        style=dashed,");
    lines.push(`        color="${MECHANISM_COLOR}",`);
    lines.push("        penwidth=1.6");
    lines.push("    ];");
    mechanisms.forEach((_, index) => {
      lines.push(`    ${activity.id}:p${index}:s -> M${index}:n;`);
    });
  }

  lines.push("}");
  lines.push("");
  return lines.join("\n");
}

function renderDecompositionDot(node: string, activities: Activity[]): string {
  const derived = deriveBoundary(activities);
  const inputs = presentItems(derived.inputs);
  const outputs = presentItems(derived.outputs);
  const produced = new Map<string, string>();
  for (const activity of activities) {
    for (const output of activity.outputs) {
      const key = itemKey(output);
      if (key && !produced.has(key)) produced.set(key, activity.id);
    }
  }
  const mechanisms = presentItems(derived.mechanisms).filter(
    (item) => !produced.has(itemKey(item))
  );
  const controls = presentItems(derived.controls);
  const mechanismOwners = ownersByKey(activities, (activity) => activity.mechanisms);
  const controlOwners = ownersByKey(activities, (activity) => activity.controls);

  const lines: string[] = [];
  appendHeader(lines, node, "0.75", "0.75", "true");
  lines.push("    newrank=true;");
  lines.push("    edge [");
  lines.push(`        color="${FLOW_COLOR}",`);
  lines.push("        penwidth=1.6,");
  lines.push(`        fontname="${FONT}",`);
  lines.push("        fontsize=11.5,");
  lines.push('        fontcolor="#334155"');
  lines.push("    ];");
  lines.push("");

  const spacerCount = Math.max(activities.length, 1);
  if (mechanisms.length > 0 || controls.length > 0) {
    lines.push('    node [style=invis, label="", width=0.1, height=0.58, margin=0];');
    for (let index = 0; index < spacerCount; index += 1) {
      lines.push(`    S${index};`);
    }
    lines.push("");
  }

  lines.push("    node [");
  lines.push("        shape=plaintext,");
  lines.push('        style="",');
  lines.push("        width=0, height=0,");
  lines.push('        margin="0.08,0.04",');
  lines.push("        fontsize=12.5");
  lines.push("    ];");
  mechanisms.forEach((item, index) => {
    lines.push(
      `    M${index} [label=${quoted(flowLabel("M", item))}, fontcolor="${MECHANISM_FONT}"];`
    );
  });
  inputs.forEach((item, index) => {
    lines.push(
      `    I${index} [label=${quoted(flowLabel("I", item))}, fontcolor="${INPUT_FONT}"];`
    );
  });
  outputs.forEach((item, index) => {
    lines.push(
      `    O${index} [label=${quoted(flowLabel("O", item))}, fontcolor="${INPUT_FONT}"];`
    );
  });
  lines.push("");

  mechanisms.forEach((item, index) => {
    const owners = mechanismOwners.get(itemKey(item)) ?? [];
    const ownerIndex = Math.max(
      0,
      activities.findIndex((activity) => activity.id === owners[0])
    );
    const chain = Array.from({ length: ownerIndex + 1 }, (_, step) => `S${step}`);
    lines.push(`    ${chain.join(" -> ")} -> M${index} [style=invis];`);
  });
  if (mechanisms.length > 0) lines.push("");

  lines.push("    subgraph cluster_processes {");
  lines.push('        label="作業流程";');
  lines.push('        labeljust="l";');
  lines.push("        fontsize=13;");
  lines.push('        fontcolor="#475569";');
  lines.push('        style="dashed,rounded";');
  lines.push('        color="#94a3b8";');
  lines.push("        penwidth=1.5;");
  lines.push("        margin=28;");
  lines.push("");
  lines.push("        node [");
  lines.push("            shape=box,");
  lines.push('            style="rounded,filled",');
  lines.push('            fillcolor="#eef5ff",');
  lines.push('            color="#60a5fa",');
  lines.push("            penwidth=1.6,");
  lines.push('            fontcolor="#1e3a8a",');
  lines.push("            margin=0");
  lines.push("        ];");
  lines.push("");

  for (const activity of activities) {
    lines.push(`        ${activity.id} [label=<`);
    lines.push(
      `            ${activityBoxLabel(activity, {
        width: 240,
        height: 68,
        titleSize: 13,
        idSize: 10.5,
        topPorts: [],
        bottomPorts: [],
        leftPorts: [],
        rightPorts: [],
      })}`
    );
    lines.push("        >];");
    lines.push("");
  }

  const grouped = new Map<
    string,
    { from: string; to: string; labels: string[]; control: boolean; mechanism?: boolean }
  >();
  for (const activity of activities) {
    for (const item of activity.inputs) {
      const key = itemKey(item);
      const from = key ? produced.get(key) : undefined;
      if (!from || from === activity.id) continue;
      const groupKey = `${from}->${activity.id}:input`;
      const group = grouped.get(groupKey) ?? {
        from,
        to: activity.id,
        labels: [],
        control: false,
      };
      const label = itemLabel(item);
      if (label && !group.labels.includes(label)) group.labels.push(label);
      grouped.set(groupKey, group);
    }
    for (const item of activity.controls) {
      const key = itemKey(item);
      const from = key ? produced.get(key) : undefined;
      if (!from || from === activity.id) continue;
      const groupKey = `${from}->${activity.id}:control`;
      const group = grouped.get(groupKey) ?? {
        from,
        to: activity.id,
        labels: [],
        control: true,
      };
      const label = itemLabel(item);
      if (label && !group.labels.includes(`C: ${label}`)) group.labels.push(`C: ${label}`);
      grouped.set(groupKey, group);
    }
    for (const item of activity.mechanisms) {
      const key = itemKey(item);
      const from = key ? produced.get(key) : undefined;
      if (!from || from === activity.id) continue;
      const groupKey = `${from}->${activity.id}:mechanism`;
      const group = grouped.get(groupKey) ?? {
        from,
        to: activity.id,
        labels: [],
        control: false,
        mechanism: true,
      };
      const label = itemLabel(item);
      if (label && !group.labels.includes(`M: ${label}`)) group.labels.push(`M: ${label}`);
      grouped.set(groupKey, group);
    }
  }

  for (const group of grouped.values()) {
    const label = group.labels.map((text) => ` ${text}`).join("\n");
    if (group.control) {
      lines.push(
        `        ${group.from} -> ${group.to} [label=${quoted(label)}, style=dashed, color="${CONTROL_COLOR}", fontcolor="${CONTROL_FONT}"];`
      );
    } else if (group.mechanism) {
      lines.push(
        `        ${group.from} -> ${group.to} [label=${quoted(label)}, style=dashed, color="${MECHANISM_COLOR}", fontcolor="${MECHANISM_FONT}"];`
      );
    } else {
      lines.push(`        ${group.from} -> ${group.to} [label=${quoted(label)}];`);
    }
  }
  lines.push("    }");
  lines.push("");

  const inputIndex = new Map(inputs.map((item, index) => [itemKey(item), index]));
  const outputIndex = new Map(outputs.map((item, index) => [itemKey(item), index]));
  for (const activity of activities) {
    for (const item of activity.inputs) {
      const key = itemKey(item);
      if (!key || produced.has(key)) continue;
      const index = inputIndex.get(key);
      if (index != null) lines.push(`    I${index} -> ${activity.id};`);
    }
    for (const item of activity.outputs) {
      const index = outputIndex.get(itemKey(item));
      if (index != null) lines.push(`    ${activity.id} -> O${index};`);
    }
  }
  lines.push("");

  mechanisms.forEach((item, index) => {
    for (const owner of mechanismOwners.get(itemKey(item)) ?? []) {
      lines.push(`    M${index}:e -> ${owner}:w [`);
      lines.push("        constraint=false,");
      lines.push("        style=dashed,");
      lines.push(`        color="${MECHANISM_COLOR}",`);
      lines.push("        penwidth=1.8");
      lines.push("    ];");
    }
  });
  if (controls.length > 0) {
    lines.push("    node [");
    lines.push("        shape=plaintext,");
    lines.push('        style="",');
    lines.push("        width=0, height=0,");
    lines.push('        margin="0.08,0.04",');
    lines.push("        fontsize=12.5");
    lines.push("    ];");
    controls.forEach((item, index) => {
      lines.push(
        `    C${index} [label=${quoted(flowLabel("C", item))}, fontcolor="${CONTROL_FONT}"];`
      );
    });
    controls.forEach((item, index) => {
      const owner = (controlOwners.get(itemKey(item)) ?? [])[0];
      if (owner) lines.push(`    { rank=same; ${owner}; C${index}; }`);
    });
    lines.push("");
  }

  controls.forEach((item, index) => {
    for (const owner of controlOwners.get(itemKey(item)) ?? []) {
      if (produced.has(itemKey(item))) continue;
      lines.push(`    C${index}:w -> ${owner}:e [`);
      lines.push("        constraint=false,");
      lines.push("        style=dashed,");
      lines.push(`        color="${CONTROL_COLOR}",`);
      lines.push("        penwidth=1.8");
      lines.push("    ];");
    }
  });

  lines.push("}");
  lines.push("");
  return lines.join("\n");
}

export function renderPlanningDot(model: Idef0Model, node: string): string {
  model = withResolvedIcom(model);
  const diagram = model.diagrams[node];
  if (!diagram || diagram.activities.length === 0) return "";
  if (node === "A-0" || diagram.activities.length === 1) {
    return renderContextDot(node, diagram.activities[0]);
  }
  return renderDecompositionDot(node, diagram.activities);
}
