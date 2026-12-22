import { withResolvedIcom } from "./icom-ref";
import { itemKey, itemLabel } from "./model";
import { deriveBoundary } from "./verify";
import { ICOM_COLOR, type Idef0Model } from "./types";

function q(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export function renderDiagramDot(model: Idef0Model, node: string): string {
  model = withResolvedIcom(model);
  const diagram = model.diagrams[node];
  if (!diagram) return `digraph ${q(node)} {\n}\n`;

  const lines = [
    `digraph ${q(`${model.systemName}_${node}`)} {`,
    "  rankdir=LR;",
    "  splines=ortho;",
    "  nodesep=0.9;",
    "  ranksep=1.3;",
    '  fontname="Noto Sans CJK TC";',
    '  node [fontname="Noto Sans CJK TC", fontsize=11];',
    `  edge [fontname="Noto Sans CJK TC", fontsize=9, color="${ICOM_COLOR.input}"];`,
    "",
    "  // 外部邊界節點",
    '  node [shape=plaintext, style="", margin=0.05];',
  ];

  if (node === "A-0" || diagram.activities.length === 1) {
    const activity = diagram.activities[0];
    activity.inputs.forEach((item, index) => {
      lines.push(
        `  EXT_IN_${index} [label=${q(itemLabel(item))}, fontcolor="${ICOM_COLOR.input}"];`
      );
    });
    activity.controls.forEach((item, index) => {
      lines.push(
        `  EXT_CTRL_${index} [label=${q(`[C] ${itemLabel(item)}`)}, fontcolor="${ICOM_COLOR.control}"];`
      );
    });
    activity.outputs.forEach((item, index) => {
      lines.push(
        `  EXT_OUT_${index} [label=${q(itemLabel(item))}, fontcolor="${ICOM_COLOR.output}"];`
      );
    });
    activity.mechanisms.forEach((item, index) => {
      lines.push(
        `  EXT_MECH_${index} [label=${q(`[M] ${itemLabel(item)}`)}, fontcolor="${ICOM_COLOR.mechanism}"];`
      );
    });
    lines.push("");
    lines.push(
      '  node [shape=box, style="filled,rounded", fillcolor="#EFF6FF", color="#1D4ED8", penwidth=1.5, width=2.8, height=1.3];'
    );
    lines.push(`  A0 [label=${q(`${activity.name}\\n[A0]`)}];`);
    lines.push("");
    activity.inputs.forEach((_, index) => {
      lines.push(`  EXT_IN_${index} -> A0:w [color="${ICOM_COLOR.input}"];`);
    });
    activity.controls.forEach((_, index) => {
      lines.push(
        `  EXT_CTRL_${index} -> A0:n [style=dashed, color="${ICOM_COLOR.control}"];`
      );
    });
    activity.outputs.forEach((_, index) => {
      lines.push(`  A0:e -> EXT_OUT_${index} [color="${ICOM_COLOR.output}"];`);
    });
    activity.mechanisms.forEach((_, index) => {
      lines.push(
        `  EXT_MECH_${index} -> A0:s [style=dotted, color="${ICOM_COLOR.mechanism}"];`
      );
    });
    lines.push("}");
    lines.push("");
    return lines.join("\n");
  }

  const derived = deriveBoundary(diagram.activities);
  const produced = new Map<string, string>();
  for (const activity of diagram.activities) {
    for (const output of activity.outputs) {
      produced.set(itemKey(output), activity.id);
    }
  }

  derived.inputs.forEach((item, index) => {
    lines.push(
      `  EXT_IN_${index} [label=${q(itemLabel(item))}, fontcolor="${ICOM_COLOR.input}"];`
    );
  });
  derived.controls.forEach((item, index) => {
    lines.push(
      `  EXT_CTRL_${index} [label=${q(`[C] ${itemLabel(item)}`)}, fontcolor="${ICOM_COLOR.control}"];`
    );
  });
  derived.outputs.forEach((item, index) => {
    lines.push(
      `  EXT_OUT_${index} [label=${q(itemLabel(item))}, fontcolor="${ICOM_COLOR.output}"];`
    );
  });
  derived.mechanisms.forEach((item, index) => {
    lines.push(
      `  EXT_MECH_${index} [label=${q(`[M] ${itemLabel(item)}`)}, fontcolor="${ICOM_COLOR.mechanism}"];`
    );
  });

  const inputIndex = new Map(derived.inputs.map((item, index) => [itemKey(item), index]));
  const controlIndex = new Map(derived.controls.map((item, index) => [itemKey(item), index]));
  const outputIndex = new Map(derived.outputs.map((item, index) => [itemKey(item), index]));
  const mechIndex = new Map(derived.mechanisms.map((item, index) => [itemKey(item), index]));

  lines.push("");
  lines.push(
    '  node [shape=box, style="filled,rounded", fillcolor="#EFF6FF", color="#1D4ED8", penwidth=1.5, width=2.5, height=1.2];'
  );
  for (const activity of diagram.activities) {
    lines.push(
      `  ${activity.id} [label=${q(`${activity.name}\\n[${activity.id}]`)}];`
    );
  }

  lines.push("");
  lines.push("  // ICOM 四向連線 (:w 左進, :n 上進, :e 右出, :s 下進)");
  for (const activity of diagram.activities) {
    for (const input of activity.inputs) {
      const key = itemKey(input);
      const src = produced.get(key);
      if (src) {
        lines.push(
          `  ${src}:e -> ${activity.id}:w [xlabel=${q(itemLabel(input))}, color="${ICOM_COLOR.input}", fontcolor="${ICOM_COLOR.input}"];`
        );
      } else {
        const index = inputIndex.get(key);
        if (index != null) {
          lines.push(
            `  EXT_IN_${index} -> ${activity.id}:w [color="${ICOM_COLOR.input}"];`
          );
        }
      }
    }
    for (const control of activity.controls) {
      const key = itemKey(control);
      const src = produced.get(key);
      if (src) {
        lines.push(
          `  ${src}:e -> ${activity.id}:n [xlabel=${q(itemLabel(control))}, style=dashed, color="${ICOM_COLOR.control}", fontcolor="${ICOM_COLOR.control}"];`
        );
      } else {
        const index = controlIndex.get(key);
        if (index != null) {
          lines.push(
            `  EXT_CTRL_${index} -> ${activity.id}:n [style=dashed, color="${ICOM_COLOR.control}"];`
          );
        }
      }
    }
    for (const mech of activity.mechanisms) {
      const index = mechIndex.get(itemKey(mech));
      if (index != null) {
        lines.push(
          `  EXT_MECH_${index} -> ${activity.id}:s [style=dotted, color="${ICOM_COLOR.mechanism}"];`
        );
      }
    }
    for (const output of activity.outputs) {
      const index = outputIndex.get(itemKey(output));
      if (index != null) {
        lines.push(
          `  ${activity.id}:e -> EXT_OUT_${index} [color="${ICOM_COLOR.output}"];`
        );
      }
    }
  }

  lines.push("}");
  lines.push("");
  return lines.join("\n");
}
