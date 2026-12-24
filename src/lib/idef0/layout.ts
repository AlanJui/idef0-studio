import { parentForDiagram } from "./analyze";
import { boundaryIcomLabel, workbenchItemName } from "./icom-label";
import { withResolvedIcom } from "./icom-ref";
import { itemKey } from "./model";
import type { Activity, Diagram, IcomItem, IcomKind, Idef0Model } from "./types";

export type Point = { x: number; y: number };

export type LayoutBox = {
  id: string;
  number: number;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type LayoutLabel = {
  id: string;
  kind: IcomKind | "caption";
  text: string;
  x: number;
  y: number;
  anchor: "start" | "middle" | "end";
};

export type LayoutArrow = {
  id: string;
  kind: IcomKind;
  points: Point[];
  label?: string;
  labelAt?: Point;
  arrow?: boolean;
};

export type DiagramLayout = {
  width: number;
  height: number;
  node: string;
  title: string;
  boxes: LayoutBox[];
  labels: LayoutLabel[];
  arrows: LayoutArrow[];
};

const BOX_W = 228;
const BOX_H = 92;
const CONTEXT_W = 300;
const CONTEXT_H = 124;

function wrapCount(text: string, maxChars: number): string[] {
  const chars = [...text];
  if (chars.length <= maxChars) return [text];
  const lines: string[] = [];
  let index = 0;
  while (index < chars.length && lines.length < 3) {
    const remaining = chars.length - index;
    const take = remaining <= maxChars ? remaining : maxChars;
    lines.push(chars.slice(index, index + take).join(""));
    index += take;
  }
  if (lines.length >= 2 && [...lines[lines.length - 1]].length === 1) {
    const last = lines.pop() ?? "";
    const prev = lines.pop() ?? "";
    const combined = [...prev];
    lines.push(combined.slice(0, -1).join(""));
    lines.push(`${combined[combined.length - 1] ?? ""}${last}`);
  }
  return lines.filter(Boolean);
}

export function boxTitleLines(name: string, maxChars = 12): string[] {
  return wrapCount(name || "未命名活動", maxChars);
}

function sidePorts(count: number, start: number, length: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [start + length / 2];
  const pad = 14;
  const usable = Math.max(8, length - pad * 2);
  return Array.from({ length: count }, (_, index) => start + pad + (usable * index) / (count - 1));
}

function labelPixelWidth(text: string): number {
  return [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 12.5 : 7.2), 0);
}

function sideLabelOverflow(labels: string[], boxW: number): number {
  if (labels.length === 0) return 0;
  const xs = sidePorts(labels.length, 0, boxW);
  let overflow = 0;
  labels.forEach((label, index) => {
    const half = labelPixelWidth(label) / 2;
    overflow = Math.max(overflow, half - xs[index], half - (boxW - xs[index]));
  });
  return Math.max(0, overflow);
}

function boxWidthForSideLabels(labels: string[], minWidth: number, rows = 1): number {
  if (labels.length === 0) return minWidth;
  if (labels.length === 1) {
    return Math.max(minWidth, Math.ceil(labelPixelWidth(labels[0]) + 20));
  }
  let width = minWidth;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const xs = sidePorts(labels.length, 0, width);
    let fits = true;
    for (let i = 0; i < labels.length; i += 1) {
      for (let j = i + 1; j < labels.length; j += 1) {
        if (rows > 1 && i % rows !== j % rows) continue;
        const gap =
          Math.abs(xs[j] - xs[i]) -
          (labelPixelWidth(labels[i]) + labelPixelWidth(labels[j])) / 2;
        if (gap < 10) {
          fits = false;
          width += 28;
          break;
        }
      }
      if (!fits) break;
    }
    if (fits) return Math.ceil(width);
  }
  return Math.ceil(width);
}

function polyline(points: Point[]): Point[] {
  const cleaned: Point[] = [];
  for (const point of points) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || prev.x !== point.x || prev.y !== point.y) cleaned.push(point);
  }
  return cleaned;
}

type PortBag = {
  inputs: IcomItem[];
  controls: IcomItem[];
  outputs: IcomItem[];
  mechanisms: IcomItem[];
};

function bagsFor(activities: Activity[]): Map<string, PortBag> {
  const map = new Map<string, PortBag>();
  for (const activity of activities) {
    map.set(activity.id, {
      inputs: activity.inputs,
      controls: activity.controls,
      outputs: activity.outputs,
      mechanisms: activity.mechanisms,
    });
  }
  return map;
}

function producedBy(activities: Activity[]): Map<string, Activity> {
  const map = new Map<string, Activity>();
  for (const activity of activities) {
    for (const output of activity.outputs) {
      const key = itemKey(output);
      if (key && !map.has(key)) map.set(key, activity);
    }
  }
  return map;
}

function parentOutputIndex(parentItems: IcomItem[], item: IcomItem): number {
  const key = itemKey(item);
  if (!key) return -1;
  return parentItems.findIndex((parent) => itemKey(parent) === key);
}

function outputDiagramLabel(
  activity: Activity,
  index: number,
  item: IcomItem,
  parentItems: IcomItem[],
): string {
  if (parentOutputIndex(parentItems, item) >= 0) {
    return boundaryIcomLabel("output", parentItems, item);
  }
  const name = workbenchItemName(item, "output");
  const code = `${activity.id}.O${index + 1}`;
  return name ? `${code} ${name}` : code;
}

export function layoutDiagram(model: Idef0Model, node: string): DiagramLayout {
  model = withResolvedIcom(model);
  const diagram = model.diagrams[node];
  if (!diagram) {
    return {
      width: 640,
      height: 360,
      node,
      title: node,
      boxes: [],
      labels: [],
      arrows: [],
    };
  }
  if (node === "A-0" || diagram.activities.length === 1) {
    return layoutContext(model, diagram);
  }
  return layoutDecomposition(model, diagram);
}

function layoutContext(model: Idef0Model, diagram: Diagram): DiagramLayout {
  const activity = diagram.activities[0];
  const inputs = activity?.inputs ?? [];
  const controls = activity?.controls ?? [];
  const outputs = activity?.outputs ?? [];
  const mechanisms = activity?.mechanisms ?? [];
  const parent = parentForDiagram(model, diagram.node) ?? activity;

  const left = 320;
  const top = 150 + Math.max(0, controls.length - 1) * 18;
  const controlLabels = controls.map((item) =>
    boundaryIcomLabel("control", parent?.controls ?? controls, item),
  );
  const mechanismLabels = mechanisms.map((item) =>
    boundaryIcomLabel("mechanism", parent?.mechanisms ?? mechanisms, item),
  );
  const boxW = Math.max(
    CONTEXT_W,
    mechanisms.length > 2 ? 460 : CONTEXT_W,
    boxWidthForSideLabels(controlLabels, CONTEXT_W),
    boxWidthForSideLabels(mechanismLabels, CONTEXT_W, mechanisms.length > 2 ? 2 : 1),
  );
  const width = Math.max(1120, left + boxW + 420);
  const mechRows = mechanisms.length > 2 ? 2 : mechanisms.length > 0 ? 1 : 0;
  const height = Math.max(560, top + CONTEXT_H + 120 + mechRows * 36);
  const box: LayoutBox = {
    id: activity?.id ?? "A0",
    number: 0,
    name: activity?.name || model.systemName,
    x: (width - boxW) / 2,
    y: top,
    w: boxW,
    h: CONTEXT_H,
  };

  const labels: LayoutLabel[] = [];
  const arrows: LayoutArrow[] = [];

  const inputYs = sidePorts(inputs.length, box.y, box.h);
  inputs.forEach((item, index) => {
    const y = inputYs[index];
    labels.push({
      id: `in-${index}`,
      kind: "input",
      text: boundaryIcomLabel("input", parent?.inputs ?? inputs, item),
      x: box.x - 28,
      y: y + 4,
      anchor: "end",
    });
    arrows.push({
      id: `in-arrow-${index}`,
      kind: "input",
      points: [
        { x: box.x - 24, y },
        { x: box.x, y },
      ],
    });
  });

  const outputYs = sidePorts(outputs.length, box.y, box.h);
  outputs.forEach((item, index) => {
    const y = outputYs[index];
    labels.push({
      id: `out-${index}`,
      kind: "output",
      text: boundaryIcomLabel("output", parent?.outputs ?? outputs, item),
      x: box.x + box.w + 28,
      y: y + 4,
      anchor: "start",
    });
    arrows.push({
      id: `out-arrow-${index}`,
      kind: "output",
      points: [
        { x: box.x + box.w, y },
        { x: box.x + box.w + 24, y },
      ],
    });
  });

  const controlXs = sidePorts(controls.length, box.x, box.w);
  controls.forEach((item, index) => {
    const x = controlXs[index];
    labels.push({
      id: `ctrl-${index}`,
      kind: "control",
      text: boundaryIcomLabel("control", parent?.controls ?? controls, item),
      x,
      y: box.y - 36,
      anchor: "middle",
    });
    arrows.push({
      id: `ctrl-arrow-${index}`,
      kind: "control",
      points: [
        { x, y: box.y - 28 },
        { x, y: box.y },
      ],
    });
  });

  const mechXs = sidePorts(mechanisms.length, box.x, box.w);
  mechanisms.forEach((item, index) => {
    const x = mechXs[index];
    const row = mechanisms.length > 2 ? index % 2 : 0;
    const labelY = box.y + box.h + 52 + row * 28;
    labels.push({
      id: `mech-${index}`,
      kind: "mechanism",
      text: boundaryIcomLabel("mechanism", parent?.mechanisms ?? mechanisms, item),
      x,
      y: labelY,
      anchor: "middle",
    });
    arrows.push({
      id: `mech-arrow-${index}`,
      kind: "mechanism",
      points: polyline([
        { x, y: labelY - 16 },
        { x, y: box.y + box.h },
      ]),
    });
  });

  return {
    width,
    height,
    node: diagram.node,
    title: diagram.title || model.systemName,
    boxes: [box],
    labels,
    arrows,
  };
}

function layoutDecomposition(model: Idef0Model, diagram: Diagram): DiagramLayout {
  const activities = diagram.activities;
  const n = activities.length;
  const parent = parentForDiagram(model, diagram.node);
  const maxOutputs = Math.max(
    1,
    ...activities.map((activity) => activity.outputs.filter((item) => itemKey(item)).length)
  );
  const produced = producedBy(activities);
  const boxW = Math.max(
    BOX_W,
    ...activities.map((activity) => {
      const controlLabels = activity.controls
        .filter((item) => {
          const key = itemKey(item);
          return key && !produced.has(key);
        })
        .map((item) => boundaryIcomLabel("control", parent?.controls ?? [], item));
      const mechanismLabels = activity.mechanisms
        .filter((item) => itemKey(item))
        .map((item) => boundaryIcomLabel("mechanism", parent?.mechanisms ?? [], item));
      return Math.max(
        boxWidthForSideLabels(controlLabels, BOX_W),
        boxWidthForSideLabels(mechanismLabels, BOX_W),
      );
    }),
  );
  const sideOverflow = Math.max(
    0,
    ...activities.map((activity) => {
      const controlLabels = activity.controls
        .filter((item) => {
          const key = itemKey(item);
          return key && !produced.has(key);
        })
        .map((item) => boundaryIcomLabel("control", parent?.controls ?? [], item));
      const mechanismLabels = activity.mechanisms
        .filter((item) => itemKey(item))
        .map((item) => boundaryIcomLabel("mechanism", parent?.mechanisms ?? [], item));
      return Math.max(
        sideLabelOverflow(controlLabels, boxW),
        sideLabelOverflow(mechanismLabels, boxW),
      );
    }),
  );
  const internalLabelWidth = Math.max(
    0,
    ...activities.flatMap((activity) =>
      activity.outputs.map((item, index) =>
        labelPixelWidth(
          outputDiagramLabel(activity, index, item, parent?.outputs ?? []),
        ),
      ),
    ),
  );
  const boundaryInputWidth = Math.max(
    0,
    ...activities.flatMap((activity) =>
      activity.inputs
        .filter((item) => {
          const key = itemKey(item);
          return key && !produced.has(key);
        })
        .map((item) =>
          labelPixelWidth(boundaryIcomLabel("input", parent?.inputs ?? [], item)),
        ),
    ),
  );
  const boundaryOutputWidth = Math.max(
    0,
    ...activities.flatMap((activity) =>
      activity.outputs.map((item) =>
        labelPixelWidth(boundaryIcomLabel("output", parent?.outputs ?? [], item)),
      ),
    ),
  );
  const channelGap = Math.max(
    88,
    36 + maxOutputs * 16,
    sideOverflow * 2 + 48,
    internalLabelWidth + sideOverflow + 40,
  );
  const left = Math.max(360, boundaryInputWidth + 64);
  const top = 108;
  const stepX = boxW + channelGap;
  const stepY = 188;
  const width = left + (n - 1) * stepX + boxW + Math.max(340, boundaryOutputWidth + 72);
  const height = top + (n - 1) * stepY + BOX_H + 110;

  const boxes: LayoutBox[] = activities.map((activity, index) => ({
    id: activity.id,
    number: activity.number,
    name: activity.name,
    x: left + index * stepX,
    y: top + index * stepY,
    w: boxW,
    h: BOX_H,
  }));
  const boxById = new Map(boxes.map((box) => [box.id, box]));
  const bags = bagsFor(activities);
  const producers = produced;

  const labels: LayoutLabel[] = [];
  const arrows: LayoutArrow[] = [];

  const consumed = new Set(
    activities.flatMap((activity) =>
      [...activity.inputs, ...activity.controls].map(itemKey).filter(Boolean)
    )
  );

  const inputPorts = assignSidePorts(boxes, bags, "inputs", "left");
  const outputPorts = assignSidePorts(boxes, bags, "outputs", "right");
  const controlPorts = assignSidePorts(boxes, bags, "controls", "top");
  const mechPorts = assignSidePorts(boxes, bags, "mechanisms", "bottom");

  for (const activity of activities) {
    const box = boxById.get(activity.id);
    if (!box) continue;

    activity.inputs.forEach((item, index) => {
      const key = itemKey(item);
      if (!key || producers.has(key)) return;
      const port = inputPorts.get(`${activity.id}:${key}`);
      if (port == null) return;
      labels.push({
        id: `ext-in-${activity.id}-${index}`,
        kind: "input",
        text: boundaryIcomLabel("input", parent?.inputs ?? [], item),
        x: box.x - 44,
        y: port + 4,
        anchor: "end",
      });
      arrows.push({
        id: `ext-in-${key}-${activity.id}`,
        kind: "input",
        points: [
          { x: box.x - 36, y: port },
          { x: box.x, y: port },
        ],
      });
    });

    activity.outputs.forEach((item, index) => {
      const key = itemKey(item);
      const parentAssigned = parentOutputIndex(parent?.outputs ?? [], item) >= 0;
      if (!key || (consumed.has(key) && !parentAssigned)) return;
      const port = outputPorts.get(`${activity.id}:${key}`);
      if (port == null) return;
      arrows.push({
        id: `ext-out-${key}-${activity.id}`,
        kind: "output",
        points: [
          { x: box.x + box.w, y: port },
          { x: box.x + box.w + 36, y: port },
        ],
      });
      labels.push({
        id: `ext-out-${activity.id}-${index}`,
        kind: "output",
        text: outputDiagramLabel(activity, index, item, parent?.outputs ?? []),
        x: box.x + box.w + 44,
        y: port + 4,
        anchor: "start",
      });
    });

    activity.controls.forEach((item, index) => {
      const key = itemKey(item);
      if (!key || producers.has(key)) return;
      const port = controlPorts.get(`${activity.id}:${key}`);
      if (port == null) return;
      labels.push({
        id: `ext-ctrl-${activity.id}-${index}`,
        kind: "control",
        text: boundaryIcomLabel("control", parent?.controls ?? [], item),
        x: port,
        y: box.y - 34,
        anchor: "middle",
      });
      arrows.push({
        id: `ext-ctrl-${key}-${activity.id}`,
        kind: "control",
        points: [
          { x: port, y: box.y - 26 },
          { x: port, y: box.y },
        ],
      });
    });

    activity.mechanisms.forEach((item, index) => {
      const key = itemKey(item);
      if (!key) return;
      const port = mechPorts.get(`${activity.id}:${key}`);
      if (port == null) return;
      const labelY = box.y + box.h + 40;
      labels.push({
        id: `ext-mech-${activity.id}-${index}`,
        kind: "mechanism",
        text: boundaryIcomLabel("mechanism", parent?.mechanisms ?? [], item),
        x: port,
        y: labelY,
        anchor: "middle",
      });
      arrows.push({
        id: `ext-mech-${key}-${activity.id}`,
        kind: "mechanism",
        points: [
          { x: port, y: labelY - 16 },
          { x: port, y: box.y + box.h },
        ],
      });
    });
  }

  for (const activity of activities) {
    for (const output of activity.outputs) {
      const key = itemKey(output);
      if (!key) continue;
      const consumers = activities.filter(
        (other) =>
          other.id !== activity.id &&
          [...other.inputs, ...other.controls].some((item) => itemKey(item) === key)
      );
      if (consumers.length === 0) continue;
      const producerBox = boxById.get(activity.id);
      const outPort = outputPorts.get(`${activity.id}:${key}`);
      if (!producerBox || outPort == null) continue;
      const siblingIndex = Math.max(
        0,
        activity.outputs.findIndex((item) => itemKey(item) === key)
      );
      const parentAssigned =
        parentOutputIndex(parent?.outputs ?? [], output) >= 0;
      const channelX =
        producerBox.x + producerBox.w + Math.max(18, sideOverflow + 16) + siblingIndex * 14;
      arrows.push({
        id: `int-trunk-${activity.id}-${key}`,
        kind: "output",
        points: [
          { x: producerBox.x + producerBox.w, y: outPort },
          { x: channelX, y: outPort },
        ],
        arrow: false,
      });
      if (!parentAssigned) {
        labels.push({
          id: `int-label-${activity.id}-${key}`,
          kind: "output",
          text: outputDiagramLabel(activity, siblingIndex, output, parent?.outputs ?? []),
          x: channelX + 8,
          y: outPort - 8,
          anchor: "start",
        });
      }
      consumers.forEach((consumer) => {
        const consumerBox = boxById.get(consumer.id);
        if (!consumerBox) return;
        const asControl = consumer.controls.some((item) => itemKey(item) === key);
        if (asControl) {
          const port = controlPorts.get(`${consumer.id}:${key}`);
          if (port == null) return;
          const riseY = consumerBox.y - 22;
          arrows.push({
            id: `int-ctrl-${activity.id}-${consumer.id}-${key}`,
            kind: "control",
            points: polyline([
              { x: channelX, y: outPort },
              { x: channelX, y: riseY },
              { x: port, y: riseY },
              { x: port, y: consumerBox.y },
            ]),
          });
          return;
        }
        const port = inputPorts.get(`${consumer.id}:${key}`);
        if (port == null) return;
        arrows.push({
          id: `int-in-${activity.id}-${consumer.id}-${key}`,
          kind: "input",
          points: polyline([
            { x: channelX, y: outPort },
            { x: channelX, y: port },
            { x: consumerBox.x, y: port },
          ]),
        });
      });
    }
  }

  return {
    width,
    height,
    node: diagram.node,
    title: diagram.title || model.systemName,
    boxes,
    labels,
    arrows,
  };
}

function assignSidePorts(
  boxes: LayoutBox[],
  bags: Map<string, PortBag>,
  field: keyof PortBag,
  side: "left" | "right" | "top" | "bottom"
): Map<string, number> {
  const ports = new Map<string, number>();
  for (const box of boxes) {
    const items = bags.get(box.id)?.[field] ?? [];
    const values =
      side === "left" || side === "right"
        ? sidePorts(items.length, box.y, box.h)
        : sidePorts(items.length, box.x, box.w);
    items.forEach((item, index) => {
      ports.set(`${box.id}:${itemKey(item)}`, values[index]);
    });
  }
  return ports;
}

export function arrowHead(points: Point[]): string {
  if (points.length < 2) return "";
  const end = points[points.length - 1];
  const prev = points[points.length - 2];
  const dx = end.x - prev.x;
  const dy = end.y - prev.y;
  const size = 8;
  if (Math.abs(dx) >= Math.abs(dy)) {
    const dir = dx >= 0 ? 1 : -1;
    return `${end.x},${end.y} ${end.x - dir * size},${end.y - 4} ${end.x - dir * size},${end.y + 4}`;
  }
  const dir = dy >= 0 ? 1 : -1;
  return `${end.x},${end.y} ${end.x - 4},${end.y - dir * size} ${end.x + 4},${end.y - dir * size}`;
}
