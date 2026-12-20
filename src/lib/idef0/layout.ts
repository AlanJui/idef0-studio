import { itemKey, itemLabel } from "./model";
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

export function layoutDiagram(model: Idef0Model, node: string): DiagramLayout {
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

  const left = 280;
  const top = 150 + Math.max(0, controls.length - 1) * 18;
  const boxW = Math.max(CONTEXT_W, mechanisms.length > 2 ? 460 : CONTEXT_W);
  const width = Math.max(1120, left + boxW + 340);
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
      text: itemLabel(item),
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
      text: itemLabel(item),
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
      text: itemLabel(item),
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
      text: itemLabel(item),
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
  const left = 320;
  const top = 128;
  const stepX = 250;
  const stepY = 132;
  const width = left + (n - 1) * stepX + BOX_W + 320;
  const height = top + (n - 1) * stepY + BOX_H + 230;

  const boxes: LayoutBox[] = activities.map((activity, index) => ({
    id: activity.id,
    number: activity.number,
    name: activity.name,
    x: left + index * stepX,
    y: top + index * stepY,
    w: BOX_W,
    h: BOX_H,
  }));
  const boxById = new Map(boxes.map((box) => [box.id, box]));
  const bags = bagsFor(activities);
  const producers = producedBy(activities);

  const labels: LayoutLabel[] = [];
  const arrows: LayoutArrow[] = [];

  const externalInputs = uniqueExternal(
    activities.flatMap((activity) => activity.inputs),
    producers
  );
  const externalControls = uniqueExternal(
    activities.flatMap((activity) => activity.controls),
    producers
  );
  const consumed = new Set(
    activities.flatMap((activity) =>
      [...activity.inputs, ...activity.controls].map(itemKey).filter(Boolean)
    )
  );
  const externalOutputs = uniqueItemsByName(
    activities
      .flatMap((activity) => activity.outputs)
      .filter((item) => !consumed.has(itemKey(item)))
  );
  const mechanisms = uniqueItemsByName(activities.flatMap((activity) => activity.mechanisms));

  const inputPorts = assignSidePorts(boxes, bags, "inputs", "left");
  const outputPorts = assignSidePorts(boxes, bags, "outputs", "right");
  const controlPorts = assignSidePorts(boxes, bags, "controls", "top");
  const mechPorts = assignSidePorts(boxes, bags, "mechanisms", "bottom");

  externalInputs.forEach((item, index) => {
    const y = 78 + index * 36;
    labels.push({
      id: `ext-in-${index}`,
      kind: "input",
      text: itemLabel(item),
      x: 24,
      y: y + 4,
      anchor: "start",
    });
    const consumers = activities.filter((activity) =>
      activity.inputs.some((input) => itemKey(input) === itemKey(item))
    );
    consumers.forEach((consumer, consumerIndex) => {
      const box = boxById.get(consumer.id);
      const port = inputPorts.get(`${consumer.id}:${itemKey(item)}`);
      if (!box || port == null) return;
      const joinX = 268 + consumerIndex * 8;
      arrows.push({
        id: `ext-in-${itemKey(item)}-${consumer.id}`,
        kind: "input",
        points: polyline([
          { x: 276, y },
          { x: joinX, y },
          { x: joinX, y: port },
          { x: box.x, y: port },
        ]),
      });
    });
  });

  externalOutputs.forEach((item, index) => {
    const producer = producers.get(itemKey(item));
    const box = producer ? boxById.get(producer.id) : undefined;
    const port = producer ? outputPorts.get(`${producer.id}:${itemKey(item)}`) : undefined;
    const y = box && port != null ? port : 90 + index * 36;
    const labelX = width - 24;
    labels.push({
      id: `ext-out-${index}`,
      kind: "output",
      text: itemLabel(item),
      x: labelX,
      y: y + 4,
      anchor: "end",
    });
    if (box && port != null) {
      arrows.push({
        id: `ext-out-${itemKey(item)}`,
        kind: "output",
        points: polyline([
          { x: box.x + box.w, y: port },
          { x: width - 280, y: port },
        ]),
      });
    }
  });

  externalControls.forEach((item, index) => {
    const x = left + index * 150;
    labels.push({
      id: `ext-ctrl-${index}`,
      kind: "control",
      text: itemLabel(item),
      x,
      y: 36,
      anchor: "start",
    });
    const consumers = activities.filter((activity) =>
      activity.controls.some((control) => itemKey(control) === itemKey(item))
    );
    consumers.forEach((consumer) => {
      const box = boxById.get(consumer.id);
      const port = controlPorts.get(`${consumer.id}:${itemKey(item)}`);
      if (!box || port == null) return;
      arrows.push({
        id: `ext-ctrl-${itemKey(item)}-${consumer.id}`,
        kind: "control",
        points: polyline([
          { x: x + 20, y: 48 },
          { x: x + 20, y: 64 },
          { x: port, y: 64 },
          { x: port, y: box.y },
        ]),
      });
    });
  });

  mechanisms.forEach((item, index) => {
    const y = height - 58 - (mechanisms.length - 1 - index) * 28;
    labels.push({
      id: `ext-mech-${index}`,
      kind: "mechanism",
      text: itemLabel(item),
      x: 24,
      y,
      anchor: "start",
    });
    const consumers = activities.filter((activity) =>
      activity.mechanisms.some((mech) => itemKey(mech) === itemKey(item))
    );
    consumers.forEach((consumer) => {
      const box = boxById.get(consumer.id);
      const port = mechPorts.get(`${consumer.id}:${itemKey(item)}`);
      if (!box || port == null) return;
      arrows.push({
        id: `ext-mech-${itemKey(item)}-${consumer.id}`,
        kind: "mechanism",
        points: polyline([
          { x: 250, y: y - 6 },
          { x: port, y: y - 6 },
          { x: port, y: box.y + box.h },
        ]),
      });
    });
  });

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
      const siblingIndex = activity.outputs.findIndex((item) => itemKey(item) === key);
      const busX = producerBox.x + producerBox.w + 22 + Math.max(0, siblingIndex) * 10;
      arrows.push({
        id: `int-trunk-${activity.id}-${key}`,
        kind: "output",
        points: [
          { x: producerBox.x + producerBox.w, y: outPort },
          { x: busX, y: outPort },
        ],
        label: itemLabel(output),
        labelAt: { x: busX + 8, y: outPort - 8 },
      });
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
              { x: busX, y: outPort },
              { x: busX, y: riseY },
              { x: port, y: riseY },
              { x: port, y: consumerBox.y },
            ]),
          });
          return;
        }
        const port = inputPorts.get(`${consumer.id}:${key}`);
        if (port == null) return;
        const approachX = consumerBox.x - 22;
        arrows.push({
          id: `int-in-${activity.id}-${consumer.id}-${key}`,
          kind: "input",
          points: polyline([
            { x: busX, y: outPort },
            { x: busX, y: port },
            { x: approachX, y: port },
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

function uniqueItemsByName(items: IcomItem[]): IcomItem[] {
  const seen = new Set<string>();
  const result: IcomItem[] = [];
  for (const item of items) {
    const key = itemKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function uniqueExternal(
  items: IcomItem[],
  producers: Map<string, Activity>
): IcomItem[] {
  return uniqueItemsByName(items.filter((item) => !producers.has(itemKey(item))));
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
