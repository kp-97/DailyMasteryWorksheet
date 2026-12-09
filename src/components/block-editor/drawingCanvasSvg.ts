export type Tool = "pen" | "line" | "arrow" | "rect" | "ellipse" | "text";

export interface Point {
  x: number;
  y: number;
}

export type DrawElement =
  | { id: string; tool: "pen"; points: Point[]; color: string; width: number }
  | {
      id: string;
      tool: "line" | "arrow" | "rect" | "ellipse";
      start: Point;
      end: Point;
      color: string;
      width: number;
    }
  | {
      id: string;
      tool: "text";
      pos: Point;
      text: string;
      color: string;
      fontSize: number;
    };

export const CANVAS_W = 640;
export const CANVAS_H = 380;
export const GRID_STEP = 20;

export const COLORS = [
  { label: "Black", value: "#0f172a" },
  { label: "Blue", value: "#2563eb" },
  { label: "Red", value: "#dc2626" },
  { label: "Green", value: "#16a34a" },
  { label: "Amber", value: "#d97706" },
];

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildSvgMarkup(
  elements: DrawElement[],
  includeGridInExport: boolean
): string {
  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS_W}" height="${CANVAS_H}" viewBox="0 0 ${CANVAS_W} ${CANVAS_H}">`
  );
  parts.push(
    `  <rect x="0" y="0" width="${CANVAS_W}" height="${CANVAS_H}" fill="#ffffff"/>`
  );

  if (includeGridInExport) {
    parts.push(`  <g stroke="#e2e8f0" stroke-width="1">`);
    for (let x = GRID_STEP; x < CANVAS_W; x += GRID_STEP) {
      parts.push(`    <line x1="${x}" y1="0" x2="${x}" y2="${CANVAS_H}"/>`);
    }
    for (let y = GRID_STEP; y < CANVAS_H; y += GRID_STEP) {
      parts.push(`    <line x1="0" y1="${y}" x2="${CANVAS_W}" y2="${y}"/>`);
    }
    parts.push(`  </g>`);
  }

  for (const el of elements) {
    if (el.tool === "pen" && el.points.length >= 2) {
      const d = el.points
        .map(
          (p, idx) =>
            `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`
        )
        .join(" ");
      parts.push(
        `  <path d="${d}" fill="none" stroke="${el.color}" stroke-width="${el.width}" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    } else if (el.tool === "line") {
      parts.push(
        `  <line x1="${el.start.x.toFixed(1)}" y1="${el.start.y.toFixed(1)}" x2="${el.end.x.toFixed(1)}" y2="${el.end.y.toFixed(1)}" stroke="${el.color}" stroke-width="${el.width}" stroke-linecap="round"/>`
      );
    } else if (el.tool === "arrow") {
      const dx = el.end.x - el.start.x;
      const dy = el.end.y - el.start.y;
      const angle = Math.atan2(dy, dx);
      const headLen = 10 + el.width * 2;
      const ax1 = el.end.x - headLen * Math.cos(angle - Math.PI / 6);
      const ay1 = el.end.y - headLen * Math.sin(angle - Math.PI / 6);
      const ax2 = el.end.x - headLen * Math.cos(angle + Math.PI / 6);
      const ay2 = el.end.y - headLen * Math.sin(angle + Math.PI / 6);
      parts.push(
        `  <g stroke="${el.color}" stroke-width="${el.width}" stroke-linecap="round" stroke-linejoin="round" fill="none">`
      );
      parts.push(
        `    <line x1="${el.start.x.toFixed(1)}" y1="${el.start.y.toFixed(1)}" x2="${el.end.x.toFixed(1)}" y2="${el.end.y.toFixed(1)}"/>`
      );
      parts.push(
        `    <polyline points="${ax1.toFixed(1)},${ay1.toFixed(1)} ${el.end.x.toFixed(1)},${el.end.y.toFixed(1)} ${ax2.toFixed(1)},${ay2.toFixed(1)}"/>`
      );
      parts.push(`  </g>`);
    } else if (el.tool === "rect") {
      const x = Math.min(el.start.x, el.end.x);
      const y = Math.min(el.start.y, el.end.y);
      const w = Math.abs(el.end.x - el.start.x);
      const h = Math.abs(el.end.y - el.start.y);
      parts.push(
        `  <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="none" stroke="${el.color}" stroke-width="${el.width}"/>`
      );
    } else if (el.tool === "ellipse") {
      const cx = (el.start.x + el.end.x) / 2;
      const cy = (el.start.y + el.end.y) / 2;
      const rx = Math.abs(el.end.x - el.start.x) / 2;
      const ry = Math.abs(el.end.y - el.start.y) / 2;
      parts.push(
        `  <ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="${el.color}" stroke-width="${el.width}"/>`
      );
    } else if (el.tool === "text" && el.text.trim()) {
      parts.push(
        `  <text x="${el.pos.x.toFixed(1)}" y="${el.pos.y.toFixed(1)}" fill="${el.color}" font-family="sans-serif" font-size="${el.fontSize}">${escapeXml(el.text)}</text>`
      );
    }
  }

  parts.push(`</svg>`);
  return parts.join("\n");
}
