import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import {
  importDiagramAsset,
  readDiagramAssetPreview,
  saveDiagramAssetBytes,
} from "../../lib/api";
import { isTauriRuntime } from "../../lib/releases";
import type {
  DiagramKind,
  DiagramPlacement,
  EmbeddedDiagram,
} from "../../types/worksheet";
import { DrawingCanvasModal } from "./DrawingCanvasModal";

function EmbeddedDiagramThumbnail({
  worksheetId,
  diagram,
}: {
  worksheetId: string;
  diagram: EmbeddedDiagram;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (diagram.kind === "tikz" || !diagram.source.trim()) {
      setUrl(null);
      return;
    }
    readDiagramAssetPreview(worksheetId, diagram.source)
      .then((res) => {
        if (!cancelled) setUrl(res);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [worksheetId, diagram.kind, diagram.source]);

  if (!url) return null;
  return (
    <div className="flex justify-center rounded-md border border-slate-200 bg-white p-1.5">
      <img
        src={url}
        alt={diagram.alt_text || diagram.caption || "Embedded diagram preview"}
        className="max-h-28 max-w-full rounded object-contain"
      />
    </div>
  );
}

export function EmbeddedDiagramsEditor({
  worksheetId,
  blockId,
  diagrams,
  onChange,
}: {
  worksheetId: string;
  blockId: string;
  diagrams: EmbeddedDiagram[];
  onChange: (next: EmbeddedDiagram[]) => void;
}) {
  const [expanded, setExpanded] = useState(diagrams.length > 0);
  const [canvasTargetIdx, setCanvasTargetIdx] = useState<number | "new" | null>(
    null
  );
  const [uploadTargetIdx, setUploadTargetIdx] = useState<number | "new" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addTikzDiagram = () => {
    setExpanded(true);
    onChange([
      ...diagrams,
      {
        kind: "tikz",
        source:
          "\\begin{tikzpicture}\n  \\draw[thick] (0,0) -- (2,0) -- (1,1.5) -- cycle;\n\\end{tikzpicture}",
        placement: "beside",
        width_fraction: 0.35,
        caption: null,
        alt_text: null,
      },
    ]);
  };

  const applyImportedAsset = (
    target: number | "new",
    kind: DiagramKind,
    filename: string
  ) => {
    setExpanded(true);
    if (target === "new") {
      onChange([
        ...diagrams,
        {
          kind,
          source: filename,
          placement: "beside",
          width_fraction: 0.38,
          caption: null,
          alt_text: null,
        },
      ]);
    } else {
      onChange(
        diagrams.map((d, idx) =>
          idx === target ? { ...d, kind, source: filename } : d
        )
      );
    }
  };

  const triggerUpload = async (target: number | "new") => {
    setError(null);
    if (!isTauriRuntime()) {
      setUploadTargetIdx(target);
      fileInputRef.current?.click();
      return;
    }
    try {
      const selected = await open({
        multiple: false,
        title: "Choose Diagram Image (SVG, PNG, JPG)",
        filters: [
          {
            name: "Images & SVG",
            extensions: ["svg", "png", "jpg", "jpeg"],
          },
        ],
      });
      if (!selected || typeof selected !== "string") return;
      const imported = await importDiagramAsset(worksheetId, selected);
      applyImportedAsset(target, imported.kind, imported.filename);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleBrowserFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || uploadTargetIdx === null) return;
    setError(null);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const stem = file.name.replace(/\.[^.]+$/, "") || "diagram";
      const buf = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
      const imported = await saveDiagramAssetBytes(
        worksheetId,
        stem,
        ext,
        btoa(binary)
      );
      applyImportedAsset(uploadTargetIdx, imported.kind, imported.filename);
    } catch (err) {
      setError(String(err));
    } finally {
      setUploadTargetIdx(null);
    }
  };

  const handleSaveCanvasSvg = async (svgMarkup: string) => {
    if (canvasTargetIdx === null) return;
    setError(null);
    try {
      const base64 = btoa(unescape(encodeURIComponent(svgMarkup)));
      const imported = await saveDiagramAssetBytes(
        worksheetId,
        `${blockId}_diagram`,
        "svg",
        base64
      );
      applyImportedAsset(canvasTargetIdx, "svg", imported.filename);
    } catch (err) {
      setError(String(err));
    }
  };

  const updateAt = (idx: number, patch: Partial<EmbeddedDiagram>) => {
    onChange(diagrams.map((d, i) => (i === idx ? { ...d, ...patch } : d)));
  };

  const removeAt = (idx: number) => {
    onChange(diagrams.filter((_, i) => i !== idx));
  };

  return (
    <div className="mt-2 rounded-lg border border-slate-200/80 bg-slate-50/50">
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 hover:text-slate-900"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
          <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
          <span>
            Attached Diagrams{diagrams.length > 0 ? ` (${diagrams.length})` : ""}
          </span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCanvasTargetIdx("new")}
            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700 hover:bg-indigo-100"
          >
            <Pencil className="h-2.5 w-2.5" />
            Draw
          </button>
          <button
            type="button"
            onClick={() => void triggerUpload("new")}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-2.5 w-2.5" />
            Upload
          </button>
          <button
            type="button"
            onClick={addTikzDiagram}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-2.5 w-2.5" />
            TikZ
          </button>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg"
        onChange={handleBrowserFile}
        className="hidden"
      />

      {error && (
        <div className="mx-2.5 mb-2 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] text-rose-700">
          {error}
        </div>
      )}

      {expanded && diagrams.length > 0 && (
        <div className="space-y-2 border-t border-slate-200/80 p-2.5">
          {diagrams.map((dg, idx) => (
            <div
              key={idx}
              className="space-y-2 rounded-lg border border-slate-200 bg-white p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="grid flex-1 grid-cols-3 gap-2">
                  <select
                    value={dg.placement}
                    onChange={(e) =>
                      updateAt(idx, {
                        placement: e.target.value as DiagramPlacement,
                      })
                    }
                    className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-700"
                    title="Placement"
                  >
                    <option value="above">Above</option>
                    <option value="beside">Beside (Right)</option>
                    <option value="below">Below</option>
                  </select>
                  <select
                    value={dg.kind}
                    onChange={(e) =>
                      updateAt(idx, { kind: e.target.value as DiagramKind })
                    }
                    className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-700"
                    title="Kind"
                  >
                    <option value="tikz">TikZ</option>
                    <option value="svg">SVG</option>
                    <option value="image">Image</option>
                  </select>
                  <input
                    type="number"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={dg.width_fraction}
                    onChange={(e) =>
                      updateAt(idx, {
                        width_fraction: Math.min(
                          1,
                          Math.max(
                            0.2,
                            Number.parseFloat(e.target.value) || 0.4
                          )
                        ),
                      })
                    }
                    title="Width fraction (0.2–1.0)"
                    className="rounded border border-slate-200 px-1.5 py-1 text-[11px] text-slate-700"
                  />
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Redraw on canvas"
                    onClick={() => setCanvasTargetIdx(idx)}
                    className="rounded p-1 text-indigo-600 hover:bg-indigo-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Upload replacement image/SVG"
                    onClick={() => void triggerUpload(idx)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-100"
                  >
                    <Upload className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Remove diagram"
                    onClick={() => removeAt(idx)}
                    className="rounded p-1 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <EmbeddedDiagramThumbnail worksheetId={worksheetId} diagram={dg} />

              <textarea
                rows={dg.kind === "image" ? 1 : 3}
                value={dg.source}
                onChange={(e) => updateAt(idx, { source: e.target.value })}
                placeholder={
                  dg.kind === "tikz"
                    ? "\\begin{tikzpicture} ... \\end{tikzpicture}"
                    : "diagram.svg or inline <svg>..."
                }
                className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-800 focus:bg-white focus:outline-none"
              />

              <input
                type="text"
                value={dg.caption ?? ""}
                onChange={(e) =>
                  updateAt(idx, { caption: e.target.value || null })
                }
                placeholder="Optional caption"
                className="w-full rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700"
              />
            </div>
          ))}
        </div>
      )}

      <DrawingCanvasModal
        open={canvasTargetIdx !== null}
        onClose={() => setCanvasTargetIdx(null)}
        onSaveSvg={handleSaveCanvasSvg}
      />
    </div>
  );
}
