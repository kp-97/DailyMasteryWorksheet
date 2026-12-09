import { useRef, useState } from "react";
import {
  ArrowUpRight,
  Circle,
  Grid,
  Minus,
  Pencil,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";

type Tool = "pen" | "line" | "arrow" | "rect" | "ellipse" | "text";

interface Point {
  x: number;
  y: number;
}

type DrawElement =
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

const CANVAS_W = 640;
const CANVAS_H = 380;
const GRID_STEP = 20;

const COLORS = [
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

function buildSvgMarkup(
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
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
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

export interface DrawingCanvasModalProps {
  open: boolean;
  onClose: () => void;
  onSaveSvg: (svgMarkup: string) => void | Promise<void>;
}

export function DrawingCanvasModal({
  open,
  onClose,
  onSaveSvg,
}: DrawingCanvasModalProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState("#0f172a");
  const [strokeWidth, setStrokeWidth] = useState(2);
  const [showGrid, setShowGrid] = useState(true);
  const [includeGrid, setIncludeGrid] = useState(false);
  const [elements, setElements] = useState<DrawElement[]>([]);
  const [draft, setDraft] = useState<DrawElement | null>(null);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const getPoint = (e: React.PointerEvent<SVGSVGElement>): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const scaleX = CANVAS_W / rect.width;
    const scaleY = CANVAS_H / rect.height;
    let x = (e.clientX - rect.left) * scaleX;
    let y = (e.clientY - rect.top) * scaleY;
    if (showGrid && tool !== "pen") {
      x = Math.round(x / (GRID_STEP / 2)) * (GRID_STEP / 2);
      y = Math.round(y / (GRID_STEP / 2)) * (GRID_STEP / 2);
    }
    return {
      x: Math.max(0, Math.min(CANVAS_W, x)),
      y: Math.max(0, Math.min(CANVAS_H, y)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = getPoint(e);
    if (tool === "text") {
      const label = window.prompt("Enter label text:");
      if (label && label.trim()) {
        setElements((prev) => [
          ...prev,
          {
            id: `el_${Date.now()}`,
            tool: "text",
            pos: pt,
            text: label.trim(),
            color,
            fontSize: 15,
          },
        ]);
      }
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const id = `el_${Date.now()}`;
    if (tool === "pen") {
      setDraft({ id, tool: "pen", points: [pt], color, width: strokeWidth });
    } else {
      setDraft({
        id,
        tool,
        start: pt,
        end: pt,
        color,
        width: strokeWidth,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draft) return;
    const pt = getPoint(e);
    if (draft.tool === "pen") {
      setDraft({ ...draft, points: [...draft.points, pt] });
    } else if (draft.tool !== "text") {
      setDraft({ ...draft, end: pt });
    }
  };

  const handlePointerUp = () => {
    if (!draft) return;
    setElements((prev) => [...prev, draft]);
    setDraft(null);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const svgMarkup = buildSvgMarkup(elements, includeGrid);
      await onSaveSvg(svgMarkup);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const renderElement = (el: DrawElement) => {
    if (el.tool === "pen") {
      if (el.points.length < 2) return null;
      const d = el.points
        .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x},${p.y}`)
        .join(" ");
      return (
        <path
          key={el.id}
          d={d}
          fill="none"
          stroke={el.color}
          strokeWidth={el.width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }
    if (el.tool === "line") {
      return (
        <line
          key={el.id}
          x1={el.start.x}
          y1={el.start.y}
          x2={el.end.x}
          y2={el.end.y}
          stroke={el.color}
          strokeWidth={el.width}
          strokeLinecap="round"
        />
      );
    }
    if (el.tool === "arrow") {
      const dx = el.end.x - el.start.x;
      const dy = el.end.y - el.start.y;
      const angle = Math.atan2(dy, dx);
      const headLen = 10 + el.width * 2;
      const ax1 = el.end.x - headLen * Math.cos(angle - Math.PI / 6);
      const ay1 = el.end.y - headLen * Math.sin(angle - Math.PI / 6);
      const ax2 = el.end.x - headLen * Math.cos(angle + Math.PI / 6);
      const ay2 = el.end.y - headLen * Math.sin(angle + Math.PI / 6);
      return (
        <g
          key={el.id}
          stroke={el.color}
          strokeWidth={el.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        >
          <line
            x1={el.start.x}
            y1={el.start.y}
            x2={el.end.x}
            y2={el.end.y}
          />
          <polyline
            points={`${ax1},${ay1} ${el.end.x},${el.end.y} ${ax2},${ay2}`}
          />
        </g>
      );
    }
    if (el.tool === "rect") {
      return (
        <rect
          key={el.id}
          x={Math.min(el.start.x, el.end.x)}
          y={Math.min(el.start.y, el.end.y)}
          width={Math.abs(el.end.x - el.start.x)}
          height={Math.abs(el.end.y - el.start.y)}
          fill="none"
          stroke={el.color}
          strokeWidth={el.width}
        />
      );
    }
    if (el.tool === "ellipse") {
      return (
        <ellipse
          key={el.id}
          cx={(el.start.x + el.end.x) / 2}
          cy={(el.start.y + el.end.y) / 2}
          rx={Math.abs(el.end.x - el.start.x) / 2}
          ry={Math.abs(el.end.y - el.start.y) / 2}
          fill="none"
          stroke={el.color}
          strokeWidth={el.width}
        />
      );
    }
    if (el.tool === "text") {
      return (
        <text
          key={el.id}
          x={el.pos.x}
          y={el.pos.y}
          fill={el.color}
          fontSize={el.fontSize}
          fontFamily="sans-serif"
        >
          {el.text}
        </text>
      );
    }
    return null;
  };

  const toolButtons: Array<{ id: Tool; label: string; icon: typeof Pencil }> = [
    { id: "pen", label: "Freehand", icon: Pencil },
    { id: "line", label: "Line", icon: Minus },
    { id: "arrow", label: "Arrow", icon: ArrowUpRight },
    { id: "rect", label: "Rectangle", icon: Square },
    { id: "ellipse", label: "Ellipse", icon: Circle },
    { id: "text", label: "Label", icon: Type },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Diagram Drawing Canvas
            </h3>
            <p className="text-[11px] text-slate-500">
              Sketch diagrams with vector shapes, arrows, and labels. Saved as
              crisp SVG.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2">
          <div className="flex items-center gap-1">
            {toolButtons.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                title={label}
                onClick={() => setTool(id)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  tool === id
                    ? "bg-slate-900 text-white"
                    : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              {COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  onClick={() => setColor(c.value)}
                  className={`h-5 w-5 rounded-full border-2 ${
                    color === c.value ? "border-slate-900 scale-110" : "border-white"
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>

            <select
              value={strokeWidth}
              onChange={(e) => setStrokeWidth(Number(e.target.value))}
              className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-700"
              title="Stroke width"
            >
              <option value={1.5}>Thin</option>
              <option value={2}>Medium</option>
              <option value={3.5}>Thick</option>
            </select>

            <button
              type="button"
              onClick={() => setShowGrid((v) => !v)}
              title="Toggle snap grid"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ring-1 ${
                showGrid
                  ? "bg-blue-50 text-blue-700 ring-blue-200"
                  : "bg-white text-slate-600 ring-slate-200"
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
              Grid
            </button>

            <button
              type="button"
              disabled={elements.length === 0}
              onClick={() => setElements((prev) => prev.slice(0, -1))}
              title="Undo"
              className="rounded-md bg-white p-1.5 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={elements.length === 0}
              onClick={() => setElements([])}
              title="Clear canvas"
              className="rounded-md bg-white p-1.5 text-rose-600 ring-1 ring-slate-200 hover:bg-rose-50 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* SVG Drawing Surface */}
        <div className="flex items-center justify-center bg-slate-100/70 p-4">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className="w-full max-w-[640px] cursor-crosshair touch-none rounded-lg border border-slate-300 bg-white shadow-xs"
          >
            {showGrid && (
              <g stroke="#e2e8f0" strokeWidth="1" pointerEvents="none">
                {Array.from(
                  { length: Math.floor(CANVAS_W / GRID_STEP) - 1 },
                  (_, i) => (i + 1) * GRID_STEP
                ).map((x) => (
                  <line key={`gx_${x}`} x1={x} y1={0} x2={x} y2={CANVAS_H} />
                ))}
                {Array.from(
                  { length: Math.floor(CANVAS_H / GRID_STEP) - 1 },
                  (_, i) => (i + 1) * GRID_STEP
                ).map((y) => (
                  <line key={`gy_${y}`} x1={0} y1={y} x2={CANVAS_W} y2={y} />
                ))}
              </g>
            )}
            {elements.map(renderElement)}
            {draft && renderElement(draft)}
          </svg>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={includeGrid}
              onChange={(e) => setIncludeGrid(e.target.checked)}
              className="rounded border-slate-300"
            />
            Include grid lines in exported SVG
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || elements.length === 0}
              onClick={handleSave}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save SVG Diagram"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
