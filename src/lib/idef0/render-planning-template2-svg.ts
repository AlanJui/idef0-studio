import { analyzeCurrent, type DiagramLink } from "./analyze";
import { withResolvedIcom } from "./icom-ref";
import {
  childDiagramNode,
  contextActivity,
  parentActivityId,
  parentDiagramNode,
} from "./model";
import type { Activity, IcomItem, Idef0Model } from "./types";

const K = ["inputs", "controls", "outputs", "mechanisms"] as const;
const COLORS = ["#235da6", "#a35a09", "#6245a2", "#067963"];
const ICOM = "ICOM";

type Seg = {
  net: string;
  c: string;
  x: number;
  y: number;
  X: number;
  Y: number;
  v: boolean;
};

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function same(a: IcomItem, b: IcomItem): boolean {
  return a.name.normalize() === b.name.normalize();
}

function itemsOf(activity: Activity, kindIndex: number): IcomItem[] {
  return activity[K[kindIndex]];
}

function txt(
  x: number,
  y: number,
  s: string,
  c = "#193952",
  size = 16,
  max = 200,
  anchor = "middle"
): string {
  const width =
    Array.from(s).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 1 : 0.58), 0) *
    size;
  return (
    `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${c}" font-size="${size}" ` +
    (width > max ? `textLength="${max}" lengthAdjust="spacingAndGlyphs"` : "") +
    `>${esc(s)}</text>`
  );
}

function parentActivity(model: Idef0Model, node: string): Activity | undefined {
  if (node === "A-0") return contextActivity(model);
  const parentNode = parentDiagramNode(node);
  const parentId = parentActivityId(node);
  if (!parentNode || !parentId) return undefined;
  return model.diagrams[parentNode]?.activities.find((activity) => activity.id === parentId);
}

export function renderPlanningTemplate2Svg(model: Idef0Model, node: string): string {
  model = withResolvedIcom(model);
  const diagram = model.diagrams[node];
  const parentNode = parentActivity(model, node);
  if (!diagram || !parentNode || diagram.activities.length === 0) return "";
  const parent = parentNode;

  const black = node === "A-0";
  const nodes = diagram.activities;
  const { links } = analyzeCurrent(model, node);
  const sel = -1;
  const code = node;
  const nid = (index: number) => (black ? "A0" : nodes[index]?.id ?? `${node}${index + 1}`);

  const back = links.filter(
    (edge) => edge.s != null && edge.d != null && edge.d < edge.s
  );
  const group = (s: number, r: number) =>
    links.filter((edge) => edge.s === s && edge.r === r);
  const boxWidth = (activity: Activity) =>
    Math.max(
      black ? 320 : 244,
      Math.max(activity.controls.length, activity.mechanisms.length) * 154
    );
  const spacing = 40;

  let x = 248;
  let y = black ? 180 : 137 + back.length * 22;
  const boxes = nodes.map((activity, index) => {
    const w = boxWidth(activity);
    const h = Math.max(
      black ? 144 : 106,
      spacing * Math.max(activity.inputs.length, activity.outputs.length) + 16
    );
    const box = { x, y, w, h };
    x +=
      w +
      94 +
      22 * activity.outputs.length +
      20 * (nodes[index + 1]?.inputs.length || 0);
    y +=
      h +
      96 +
      (activity.mechanisms.length ? 44 : 0) +
      (nodes[index + 1]?.controls.length ? 44 : 0);
    return box;
  });

  const last = boxes[boxes.length - 1];
  const lastOutputs = nodes[nodes.length - 1]?.outputs.length ?? 0;
  const W = last.x + last.w + 255 + Math.max(0, lastOutputs - 1) * 20;
  const H = last.y + last.h + (black ? 270 : 166);
  const ink = "#235b91";
  const segs: Seg[] = [];
  const dots: string[] = [];
  const labels: string[] = [];
  const blocks: string[] = [];
  const arrows: string[] = [];

  const port = (box: { y: number; h: number }, j: number, len: number) =>
    box.y + box.h / 2 + (j - (len - 1) / 2) * spacing;

  function segment(
    net: string,
    c: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    tip = false
  ) {
    if (x1 === x2 && y1 === y2) return;
    const vertical = x1 === x2;
    if (!vertical && y1 !== y2) throw new Error("non-orthogonal");
    segs.push({ net, c, x: x1, y: y1, X: x2, Y: y2, v: vertical });
    if (tip) {
      arrows.push(
        `<path fill="${c}" transform="translate(${x2} ${y2}) rotate(${
          vertical ? (y2 > y1 ? 90 : -90) : x2 > x1 ? 0 : 180
        })" d="M0 0L-11 -5L-11 5Z"/>`
      );
    }
  }

  function boundary(item: IcomItem, kindIndex: number): string {
    const index = itemsOf(parent, kindIndex).findIndex((other) => same(other, item));
    return `${ICOM[kindIndex]}${index < 0 ? "?" : index + 1}  ${item.name}`;
  }

  function vertical(edge: DiagramLink): number {
    const box = boxes[edge.d ?? 0];
    const count = itemsOf(nodes[edge.d ?? 0], edge.t).length;
    return box.x + (box.w * ((edge.j ?? 0) + 0.5)) / count;
  }

  nodes.forEach((activity, index) => {
    const box = boxes[index];
    const hasChild = Boolean(model.diagrams[childDiagramNode(activity.id)]);
    blocks.push(
      `<g data-i="${index}"><title>${esc(activity.description)}</title><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${
        index === sel ? "#def5f1" : "#e6f1fb"
      }" stroke="${index === sel ? "#007768" : "#284e6e"}" stroke-width="2"/>` +
        txt(box.x + box.w / 2, box.y + box.h / 2 + 5, activity.name, "#15344e", 19, box.w - 20) +
        txt(box.x + box.w - 12, box.y + box.h - 11, nid(index), "#194e70", 15, box.w - 18, "end") +
        (hasChild && !black
          ? txt(box.x + 12, box.y + box.h - 11, "子圖", "#007568", 13, 54, "start")
          : "") +
        "</g>"
    );

    activity.outputs.forEach((item, outputIndex) => {
      const net = `${index}-${outputIndex}`;
      const list = group(index, outputIndex);
      const outward = list.some((edge) => edge.d == null);
      const internal = list.filter((edge) => edge.d != null);
      const sx = box.x + box.w;
      const sy = port(box, outputIndex, activity.outputs.length);
      const rail = sx + 24 + outputIndex * 22;
      const color = internal.length ? ink : COLORS[2];
      segment(net, color, sx, sy, outward ? W - 24 : rail, sy, outward);
      const labelStart = sx + (internal.length ? 24 + activity.outputs.length * 22 : 12);
      labels.push(
        txt(
          labelStart,
          sy - 10,
          (outward ? boundary(item, 2) : item.name) + (item.type ? ` (${item.type})` : ""),
          color,
          17,
          Math.min(244, W - labelStart - 32),
          "start"
        )
      );
      const joins: number[] = [];
      for (const edge of internal) {
        const target = boxes[edge.d ?? 0];
        const control = edge.t === 1;
        const tx = control ? vertical(edge) : target.x;
        const ty = control
          ? target.y
          : port(target, edge.j ?? 0, nodes[edge.d ?? 0].inputs.length);
        const reverse = (edge.d ?? 0) < index;
        const branch = reverse
          ? 76 + back.indexOf(edge) * 22
          : control
            ? ty - 30 - (edge.j ?? 0) * 18
            : ty;
        joins.push(branch);
        if (control) {
          segment(net, COLORS[1], rail, branch, tx, branch);
          segment(net, COLORS[1], tx, branch, tx, ty, true);
        } else if (reverse) {
          const left = tx - 28 - (edge.j ?? 0) * 18;
          segment(net, color, rail, branch, left, branch);
          segment(net, color, left, branch, left, ty);
          segment(net, color, left, ty, tx, ty, true);
        } else {
          segment(net, color, rail, branch, tx, ty, true);
        }
      }
      if (joins.length) {
        const lo = Math.min(sy, ...joins);
        const hi = Math.max(sy, ...joins);
        segment(net, color, rail, lo, rail, hi);
        for (const join of new Set([sy, ...joins])) {
          if ((join > lo && join < hi) || (join === sy && outward)) {
            dots.push(`<circle cx="${rail}" cy="${join}" r="4" fill="${color}"/>`);
          }
        }
      }
    });
  });

  links
    .filter((edge) => edge.s == null)
    .forEach((edge, index) => {
      const targetIndex = edge.d ?? 0;
      const box = boxes[targetIndex];
      const net = `ext${index}`;
      const color = COLORS[edge.t];
      if (edge.t === 0) {
        const Y = port(box, edge.j ?? 0, nodes[targetIndex].inputs.length);
        segment(net, color, 24, Y, box.x, Y, true);
        labels.push(
          txt(
            32,
            Y - 10,
            boundary(edge.v, edge.t) + (edge.v.type ? ` (${edge.v.type})` : ""),
            color,
            16,
            195,
            "start"
          )
        );
      } else {
        const X = vertical(edge);
        const up = edge.t === 3;
        const Y = up ? H - (black ? 157 : 110) : black ? 111 : 94 + back.length * 22;
        segment(net, color, X, Y, X, up ? box.y + box.h : box.y, true);
        const width = box.w / itemsOf(nodes[targetIndex], edge.t).length - 9;
        labels.push(txt(X, Y + (up ? 21 : -28), boundary(edge.v, edge.t), color, 15, width));
        labels.push(
          txt(
            X,
            Y + (up ? 40 : -10),
            edge.v.type === edge.v.name ? "" : edge.v.type,
            color,
            13,
            width
          )
        );
      }
    });

  const horiz = segs.filter((segment) => !segment.v);
  const vert = segs.filter((segment) => segment.v);
  const stroke = (segment: Seg, d: string) =>
    `<path d="${d}" stroke="${segment.c}" stroke-width="2.1" fill="none"/>`;
  let lines = horiz
    .map((segment) => stroke(segment, `M${segment.x} ${segment.y}H${segment.X}`))
    .join("");
  let bridges = "";
  for (const segment of vert) {
    const top = Math.min(segment.y, segment.Y);
    const bottom = Math.max(segment.y, segment.Y);
    const X = segment.x;
    const hits = [
      ...new Set(
        horiz
          .filter(
            (other) =>
              other.net !== segment.net &&
              X > Math.min(other.x, other.X) &&
              X < Math.max(other.x, other.X) &&
              other.y > top &&
              other.y < bottom
          )
          .map((other) => other.y)
      ),
    ].sort((a, b) => a - b);
    let d = `M${X} ${top}`;
    hits.forEach((Y, hitIndex) => {
      const radius = Math.min(
        8,
        (Y - (hits[hitIndex - 1] ?? top)) * 0.45,
        ((hits[hitIndex + 1] ?? bottom) - Y) * 0.45
      );
      d += `V${Y - radius}M${X} ${Y + radius}`;
      const arc = `M${X} ${Y - radius}a${radius} ${radius} 0 0 1 0 ${2 * radius}`;
      bridges += `<g class="jump"><path d="${arc}" stroke="white" stroke-width="6" fill="none"/>${stroke(
        segment,
        arc
      )}</g>`;
    });
    lines += stroke(segment, `${d}V${bottom}`);
  }

  const footer = H - 54;
  let frame =
    `<rect width="100%" height="100%" fill="white"/><rect x="12" y="12" width="${W - 24}" height="${
      H - 24
    }" fill="none" stroke="#577087"/><rect x="13" y="${footer}" width="${W - 26}" height="41" fill="#edf4f8"/><path d="M12 ${footer}H${
      W - 12
    }M150 ${footer}v42M${W - 145} ${footer}v42" stroke="#577087"/>` +
    txt(81, footer + 27, code, "#17486b", 18, 120) +
    txt(W / 2, footer + 27, parent.name, "#193952", 18, W - 320) +
    txt(W - 78, footer + 27, "IDEF0", "#007568", 16);
  if (black && model.description) {
    frame += txt(31, footer - 17, `說明　${model.description}`, "#36576c", 15, W - 62, "start");
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="Microsoft JhengHei, sans-serif">` +
    frame +
    lines +
    bridges +
    dots.join("") +
    arrows.join("") +
    blocks.join("") +
    `<g stroke="white" stroke-width="3" paint-order="stroke">${labels.join("")}</g></svg>`
  );
}
