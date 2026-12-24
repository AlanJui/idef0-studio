import { arrowHead, boxTitleLines, layoutDiagram, type DiagramLayout } from "./layout";
import { ICOM_COLOR, type Idef0Model } from "./types";

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

type Segment = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  dash: string;
};

const HOP_RADIUS = 7;

function arrowSegments(
  points: { x: number; y: number }[],
  color: string,
  dash: string
): Segment[] {
  const segments: Segment[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const start = points[index - 1];
    const end = points[index];
    if (start.x === end.x && start.y === end.y) continue;
    segments.push({
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      color,
      dash,
    });
  }
  return segments;
}

function crosses(vertical: Segment, horizontal: Segment): number | null {
  if (vertical.x1 !== vertical.x2 || horizontal.y1 !== horizontal.y2) return null;
  const x = vertical.x1;
  const y = horizontal.y1;
  const left = Math.min(horizontal.x1, horizontal.x2);
  const right = Math.max(horizontal.x1, horizontal.x2);
  const top = Math.min(vertical.y1, vertical.y2);
  const bottom = Math.max(vertical.y1, vertical.y2);
  if (x <= left || x >= right || y <= top || y >= bottom) return null;
  return y;
}

function verticalHopPath(segment: Segment, hops: number[]): string {
  const down = segment.y2 >= segment.y1;
  const ordered = [...hops].sort((a, b) => (down ? a - b : b - a));
  let path = `M ${segment.x1} ${segment.y1}`;
  let cursor = segment.y1;
  for (const hop of ordered) {
    const before = down ? hop - HOP_RADIUS : hop + HOP_RADIUS;
    const after = down ? hop + HOP_RADIUS : hop - HOP_RADIUS;
    const clearOfStart = down ? before > cursor + 1 : before < cursor - 1;
    const clearOfEnd = down ? after < segment.y2 - 1 : after > segment.y2 + 1;
    if (!clearOfStart || !clearOfEnd) continue;
    path += ` L ${segment.x1} ${before}`;
    path += ` A ${HOP_RADIUS} ${HOP_RADIUS} 0 0 ${down ? 1 : 0} ${segment.x1} ${after}`;
    cursor = after;
  }
  path += ` L ${segment.x2} ${segment.y2}`;
  return path;
}

export function renderDiagramSvg(
  model: Idef0Model,
  node: string,
  options?: { selectedId?: string | null }
): string {
  const layout = layoutDiagram(model, node);
  return renderLayoutSvg(layout, options);
}

export function renderLayoutSvg(
  layout: DiagramLayout,
  options?: { selectedId?: string | null }
): string {
  const selectedId = options?.selectedId ?? null;
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="${escapeXml(layout.node)} ${escapeXml(layout.title)}">`
  );
  parts.push(`<rect width="100%" height="100%" fill="#0c1a2b"/>`);
  parts.push(
    `<rect x="12" y="12" width="${layout.width - 24}" height="${layout.height - 24}" fill="none" stroke="#3d5a73" stroke-width="1.5"/>`
  );
  parts.push(
    `<text x="28" y="36" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="13" fill="#a9b8c9">IDEF0</text>`
  );
  parts.push(
    `<text x="${layout.width - 28}" y="36" text-anchor="end" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="13" fill="#9ec9d6">${escapeXml(layout.node)}</text>`
  );
  parts.push(
    `<text x="${layout.width / 2}" y="36" text-anchor="middle" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="16" font-weight="700" fill="#e7eef6">${escapeXml(layout.title)}</text>`
  );

  parts.push(`<g class="icom-legend" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="11">`);
  parts.push(`<text x="28" y="${layout.height - 22}" fill="${ICOM_COLOR.input}">左 I 輸入</text>`);
  parts.push(`<text x="118" y="${layout.height - 22}" fill="${ICOM_COLOR.output}">右 O 輸出</text>`);
  parts.push(`<text x="208" y="${layout.height - 22}" fill="${ICOM_COLOR.control}">上 C 控制</text>`);
  parts.push(`<text x="298" y="${layout.height - 22}" fill="${ICOM_COLOR.mechanism}">下 M 機制</text>`);
  parts.push(`</g>`);

  const segments = layout.arrows.flatMap((arrow) => {
    const color = ICOM_COLOR[arrow.kind];
    const dash = arrow.solid
      ? ""
      : arrow.kind === "control"
        ? ' stroke-dasharray="6 4"'
        : arrow.kind === "mechanism"
          ? ' stroke-dasharray="2 4"'
          : "";
    return arrowSegments(arrow.points, color, dash);
  });
  const horizontals = segments.filter((segment) => segment.y1 === segment.y2);
  const verticals = segments.filter((segment) => segment.x1 === segment.x2);
  const diagonals = segments.filter(
    (segment) => segment.x1 !== segment.x2 && segment.y1 !== segment.y2
  );

  for (const segment of horizontals) {
    parts.push(
      `<line x1="${segment.x1}" y1="${segment.y1}" x2="${segment.x2}" y2="${segment.y2}" stroke="${segment.color}" stroke-width="2.2"${segment.dash}/>`
    );
  }
  for (const segment of diagonals) {
    parts.push(
      `<line x1="${segment.x1}" y1="${segment.y1}" x2="${segment.x2}" y2="${segment.y2}" stroke="${segment.color}" stroke-width="2.2"${segment.dash}/>`
    );
  }
  for (const segment of verticals) {
    const hops = horizontals
      .map((horizontal) => crosses(segment, horizontal))
      .filter((hop): hop is number => hop != null);
    parts.push(
      `<path d="${verticalHopPath(segment, hops)}" fill="none" stroke="${segment.color}" stroke-width="2.2"${segment.dash}/>`
    );
  }

  for (const arrow of layout.arrows) {
    const color = ICOM_COLOR[arrow.kind];
    const head = arrow.arrow === false ? "" : arrowHead(arrow.points);
    if (head) {
      parts.push(`<polygon points="${head}" fill="${color}"/>`);
    }
    if (arrow.tunnel && arrow.points[0]) {
      const tail = arrow.kind === "output" ? arrow.points[arrow.points.length - 1]! : arrow.points[0]!;
      parts.push(
        `<text x="${tail.x}" y="${tail.y + 4}" text-anchor="middle" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="14" fill="${color}">( )</text>`
      );
    }
    if (arrow.label && arrow.labelAt) {
      parts.push(
        `<text x="${arrow.labelAt.x}" y="${arrow.labelAt.y}" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="11" fill="${color}">${escapeXml(arrow.label)}</text>`
      );
    }
  }

  for (const label of layout.labels) {
    const color =
      label.kind === "caption" ? "#e7eef6" : ICOM_COLOR[label.kind];
    parts.push(
      `<text x="${label.x}" y="${label.y}" text-anchor="${label.anchor}" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="12" fill="${color}">${escapeXml(label.text)}</text>`
    );
  }

  for (const box of layout.boxes) {
    const selected = selectedId === box.id;
    parts.push(
      `<g data-activity="${escapeXml(box.id)}" class="idef0-box">`
    );
    parts.push(
      `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="4" fill="${selected ? "#1a3148" : "#12263c"}" stroke="${selected ? "#f3f7fb" : "#8fb4c4"}" stroke-width="${selected ? 2.4 : 1.8}"/>`
    );
    const lines = boxTitleLines(box.name, box.w > 260 ? 14 : 12);
    const startY = box.y + box.h / 2 - ((lines.length - 1) * 16) / 2;
    lines.forEach((line, index) => {
      parts.push(
        `<text x="${box.x + box.w / 2}" y="${startY + index * 16}" text-anchor="middle" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="14" fill="#e7eef6">${escapeXml(line)}</text>`
      );
    });
    parts.push(
      `<text x="${box.x + box.w - 8}" y="${box.y + box.h - 8}" text-anchor="end" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="11" fill="#a9b8c9">${escapeXml(box.id)}</text>`
    );
    parts.push(`</g>`);
  }

  parts.push(`</svg>`);
  return parts.join("");
}
