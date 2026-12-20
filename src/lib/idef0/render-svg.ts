import { arrowHead, boxTitleLines, layoutDiagram, type DiagramLayout } from "./layout";
import type { IcomKind, Idef0Model } from "./types";

const KIND_COLOR: Record<IcomKind, string> = {
  input: "#1e3a5f",
  control: "#9a3412",
  output: "#1e3a5f",
  mechanism: "#065f46",
};

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function pointsAttr(points: { x: number; y: number }[]): string {
  return points.map((point) => `${point.x},${point.y}`).join(" ");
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
  parts.push(`<rect width="100%" height="100%" fill="#f6f1e7"/>`);
  parts.push(
    `<rect x="12" y="12" width="${layout.width - 24}" height="${layout.height - 24}" fill="none" stroke="#1e3a5f" stroke-width="1.5"/>`
  );
  parts.push(
    `<text x="28" y="36" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="13" fill="#5b6b7c">IDEF0</text>`
  );
  parts.push(
    `<text x="${layout.width - 28}" y="36" text-anchor="end" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="13" fill="#1e3a5f">${escapeXml(layout.node)}</text>`
  );
  parts.push(
    `<text x="${layout.width / 2}" y="36" text-anchor="middle" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="16" font-weight="700" fill="#1a2332">${escapeXml(layout.title)}</text>`
  );

  parts.push(`<g class="icom-legend" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="11">`);
  parts.push(`<text x="28" y="${layout.height - 22}" fill="#1e3a5f">左 I 輸入</text>`);
  parts.push(`<text x="118" y="${layout.height - 22}" fill="#9a3412">上 C 控制</text>`);
  parts.push(`<text x="208" y="${layout.height - 22}" fill="#1e3a5f">右 O 輸出</text>`);
  parts.push(`<text x="298" y="${layout.height - 22}" fill="#065f46">下 M 機制</text>`);
  parts.push(`</g>`);

  for (const arrow of layout.arrows) {
    const color = KIND_COLOR[arrow.kind];
    const dash =
      arrow.kind === "control" ? ' stroke-dasharray="6 4"' : arrow.kind === "mechanism" ? ' stroke-dasharray="2 4"' : "";
    parts.push(
      `<polyline points="${pointsAttr(arrow.points)}" fill="none" stroke="${color}" stroke-width="1.6"${dash}/>`
    );
    const head = arrowHead(arrow.points);
    if (head) {
      parts.push(`<polygon points="${head}" fill="${color}"/>`);
    }
    if (arrow.label && arrow.labelAt) {
      parts.push(
        `<text x="${arrow.labelAt.x}" y="${arrow.labelAt.y}" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="11" fill="${color}">${escapeXml(arrow.label)}</text>`
      );
    }
  }

  for (const label of layout.labels) {
    const color =
      label.kind === "caption" ? "#1a2332" : KIND_COLOR[label.kind];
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
      `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="4" fill="${selected ? "#e8f1f8" : "#fffdf8"}" stroke="${selected ? "#b45309" : "#1e3a5f"}" stroke-width="${selected ? 2.4 : 1.8}"/>`
    );
    const lines = boxTitleLines(box.name, box.w > 260 ? 14 : 12);
    const startY = box.y + box.h / 2 - ((lines.length - 1) * 16) / 2;
    lines.forEach((line, index) => {
      parts.push(
        `<text x="${box.x + box.w / 2}" y="${startY + index * 16}" text-anchor="middle" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="14" fill="#1a2332">${escapeXml(line)}</text>`
      );
    });
    parts.push(
      `<text x="${box.x + box.w - 8}" y="${box.y + box.h - 8}" text-anchor="end" font-family="'Noto Sans TC','Microsoft JhengHei',sans-serif" font-size="11" fill="#5b6b7c">${escapeXml(box.number > 0 ? `${box.number}  ${box.id}` : box.id)}</text>`
    );
    parts.push(`</g>`);
  }

  parts.push(`</svg>`);
  return parts.join("");
}
