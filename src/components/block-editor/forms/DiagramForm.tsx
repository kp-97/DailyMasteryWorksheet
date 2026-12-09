import { useEffect, useRef, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { Image as ImageIcon, Pencil, Upload } from "lucide-react";
import { DrawingCanvasModal } from "../DrawingCanvasModal";
import {
  importDiagramAsset,
  readDiagramAssetPreview,
  saveDiagramAssetBytes,
} from "../../../lib/api";
import { isTauriRuntime } from "../../../lib/releases";
import type {
  Alignment,
  DiagramBlock,
  DiagramKind,
} from "../../../types/worksheet";

function isInlineSvgMarkup(source: string): boolean {
  const trimmed = source.trimStart();
  return trimmed.startsWith("<svg") || trimmed.startsWith("<?xml");
}

export function DiagramForm({
  worksheetId,
  block,
  onChange,
}: {
  worksheetId: string;
  block: DiagramBlock;
  onChange: (b: DiagramBlock) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [canvasOpen, setCanvasOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSaveCanvasSvg = async (svgMarkup: string) => {
    setUploadError(null);
    try {
      const base64 = btoa(unescape(encodeURIComponent(svgMarkup)));
      const imported = await saveDiagramAssetBytes(
        worksheetId,
        `${block.id}_sketch`,
        "svg",
        base64
      );
      setPreviewUrl(imported.data_url || null);
      onChange({
        ...block,
        kind: "svg",
        source: imported.filename,
      });
    } catch (err) {
      setUploadError(String(err));
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (block.kind === "tikz" || !block.source.trim()) {
      setPreviewUrl(null);
      return;
    }
    readDiagramAssetPreview(worksheetId, block.source)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [worksheetId, block.kind, block.source]);

  const handleUploadClick = async () => {
    setUploadError(null);
    if (!isTauriRuntime()) {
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
      setUploading(true);
      const imported = await importDiagramAsset(worksheetId, selected);
      setPreviewUrl(imported.data_url || null);
      onChange({
        ...block,
        kind: imported.kind,
        source: imported.filename,
      });
    } catch (err) {
      setUploadError(String(err));
    } finally {
      setUploading(false);
    }
  };

  const handleBrowserFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError(null);
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const stem = file.name.replace(/\.[^.]+$/, "") || "diagram";
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = "";
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      const imported = await saveDiagramAssetBytes(
        worksheetId,
        stem,
        ext,
        base64
      );
      setPreviewUrl(imported.data_url || null);
      onChange({
        ...block,
        kind: imported.kind,
        source: imported.filename,
      });
    } catch (err) {
      setUploadError(String(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-2.5">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Kind</span>
          <select
            value={block.kind}
            onChange={(e) =>
              onChange({ ...block, kind: e.target.value as DiagramKind })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="tikz">TikZ</option>
            <option value="svg">SVG</option>
            <option value="image">Image (PNG/JPG)</option>
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Width (0.2–1.0)
          </span>
          <input
            type="number"
            min={0.2}
            max={1}
            step={0.05}
            value={block.width_fraction}
            onChange={(e) =>
              onChange({
                ...block,
                width_fraction: Math.min(
                  1,
                  Math.max(0.2, Number.parseFloat(e.target.value) || 0.75)
                ),
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Alignment
          </span>
          <select
            value={block.alignment}
            onChange={(e) =>
              onChange({ ...block, alignment: e.target.value as Alignment })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="center">Center</option>
            <option value="left">Left</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>

      {/* Upload bar for SVG / PNG / JPG */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-3 py-2">
        <div className="flex items-center gap-2 text-[11px] text-slate-600">
          <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
          <span>
            Upload local <code>.svg</code>, <code>.png</code>, or{" "}
            <code>.jpg</code> (SVGs auto-convert to crisp vector PDF)
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCanvasOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 shadow-2xs transition hover:bg-indigo-100"
          >
            <Pencil className="h-3 w-3" />
            Draw Diagram
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={handleUploadClick}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
          >
            <Upload className="h-3 w-3" />
            {uploading ? "Uploading..." : "Upload Image / SVG"}
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg"
          onChange={handleBrowserFileChange}
          className="hidden"
        />
      </div>

      {uploadError && (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700">
          {uploadError}
        </div>
      )}

      {previewUrl && block.kind !== "tikz" && (
        <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-white p-2.5">
          <img
            src={previewUrl}
            alt={block.alt_text || block.caption || "Diagram preview"}
            className="max-h-44 max-w-full rounded object-contain"
          />
          {!isInlineSvgMarkup(block.source) && (
            <span className="mt-1.5 font-mono text-[10px] text-slate-500">
              {block.source}
            </span>
          )}
        </div>
      )}

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          {block.kind === "tikz"
            ? "TikZ Source"
            : block.kind === "svg"
              ? "SVG Filename or Inline <svg> Markup"
              : "Asset Filename"}
        </span>
        <textarea
          rows={block.kind === "image" ? 2 : 5}
          value={block.source}
          onChange={(e) => onChange({ ...block, source: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 focus:border-slate-400 focus:bg-white focus:outline-none"
        />
      </label>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Caption (optional)
        </span>
        <input
          type="text"
          value={block.caption ?? ""}
          onChange={(e) =>
            onChange({ ...block, caption: e.target.value || null })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
        />
      </label>
      <DrawingCanvasModal
        open={canvasOpen}
        onClose={() => setCanvasOpen(false)}
        onSaveSvg={handleSaveCanvasSvg}
      />
    </div>
  );
}
