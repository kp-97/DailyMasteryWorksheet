import { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Code2,
  FileText,
  FormInput,
  Loader2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useWorksheetStore } from "../store/useWorksheetStore";
import type { ExportMode } from "../types/worksheet";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

type PreviewTab = ExportMode | "tex";

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

interface PreviewPaneProps {
  width?: number;
}

export function PreviewPane({ width }: PreviewPaneProps) {
  const exportMode = useWorksheetStore((s) => s.exportMode);
  const setExportMode = useWorksheetStore((s) => s.setExportMode);
  const preview = useWorksheetStore((s) => s.preview);
  const compiling = useWorksheetStore((s) => s.compiling);
  const engineStatus = useWorksheetStore((s) => s.engineStatus);
  const recompileNow = useWorksheetStore((s) => s.recompileNow);

  const [activeTab, setActiveTab] = useState<PreviewTab>(exportMode);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(1.0);
  const [renderError, setRenderError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (activeTab !== "tex") {
      setActiveTab(exportMode);
    }
  }, [exportMode, activeTab]);

  // Load PDF bytes into pdf.js whenever pdf_base64 changes
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;

    async function loadPdf() {
      if (!preview?.pdf_base64) {
        setPdfDoc(null);
        setNumPages(0);
        setPageNum(1);
        setRenderError(null);
        return;
      }
      try {
        setRenderError(null);
        const bytes = base64ToUint8Array(preview.pdf_base64);
        const task = pdfjsLib.getDocument({ data: bytes });
        const doc = await task.promise;
        if (cancelled) {
          await doc.destroy();
          return;
        }
        loadedDoc = doc;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPageNum((prev) => Math.min(Math.max(1, prev), doc.numPages));
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : "Failed to render PDF preview."
          );
          setPdfDoc(null);
        }
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      if (loadedDoc) {
        void loadedDoc.destroy();
      }
    };
  }, [preview?.pdf_base64]);

  // Render active page onto canvas
  useEffect(() => {
    if (!pdfDoc || activeTab === "tex" || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderPage() {
      const canvas = canvasRef.current;
      if (!canvas || !pdfDoc) return;
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;
        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale: zoom * 1.25 });
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvas, canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!msg.includes("RenderingCancelled")) {
            setRenderError(msg);
          }
        }
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNum, zoom, activeTab]);

  function handleSelectTab(tab: PreviewTab) {
    setActiveTab(tab);
    if (tab !== "tex" && tab !== exportMode) {
      setExportMode(tab);
    }
  }

  const tabs: { id: PreviewTab; label: string }[] = [
    { id: "student", label: "Student PDF" },
    { id: "answer_key_inline", label: "Educator PDF (Inline Answers)" },
    { id: "answer_key_appendix", label: "Answers PDF" },
    { id: "tex", label: "LaTeX (.tex)" },
  ];

  const compileResult = preview?.result ?? null;
  const globalDiagnostics = (compileResult?.diagnostics ?? []).filter(
    (d) => !d.block_id
  );

  return (
    <section
      style={width ? { width: `${width}px` } : undefined}
      className={`flex h-full shrink-0 flex-col bg-slate-100/80 ${
        width ? "" : "w-[44%] min-w-[360px] max-w-[680px]"
      }`}
    >
      {/* Mode tabs */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {tab.id === "tex" && <Code2 className="h-3.5 w-3.5" />}
                {tab.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          title="Recompile preview"
          onClick={() => void recompileNow()}
          disabled={compiling}
          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${compiling ? "animate-spin" : ""}`}
          />
        </button>
      </div>

      {/* Status pills + PDF zoom/page toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-1.5">
          {compiling ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-700 ring-1 ring-sky-200">
              <Loader2 className="h-3 w-3 animate-spin" />
              {engineStatus && !engineStatus.cache_warm
                ? "Warming engine..."
                : "Compiling..."}
            </span>
          ) : compileResult?.ok ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-emerald-200">
              <FileText className="h-3 w-3" />
              {compileResult.page_count ?? numPages}{" "}
              {(compileResult.page_count ?? numPages) === 1 ? "page" : "pages"}
            </span>
          ) : null}

          {compileResult && compileResult.acroform_field_count > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 font-medium text-indigo-700 ring-1 ring-indigo-200">
              <FormInput className="h-3 w-3" />
              {compileResult.acroform_field_count} fillable{" "}
              {compileResult.acroform_field_count === 1 ? "field" : "fields"}
            </span>
          )}

          {compileResult?.engine_used && (
            <span className="rounded-full bg-white px-2 py-0.5 text-slate-500 ring-1 ring-slate-200">
              {compileResult.cached ? "cached" : compileResult.engine_used}
            </span>
          )}
        </div>

        {activeTab !== "tex" && numPages > 0 && (
          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center rounded-md border border-slate-200 bg-white">
              <button
                type="button"
                disabled={pageNum <= 1}
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                className="p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1.5 font-mono text-[11px]">
                {pageNum} / {numPages}
              </span>
              <button
                type="button"
                disabled={pageNum >= numPages}
                onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
                className="p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="inline-flex items-center rounded-md border border-slate-200 bg-white">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))}
                className="p-1 text-slate-600 hover:bg-slate-50"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1.0)}
                className="px-1.5 font-mono text-[11px] hover:bg-slate-50"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))}
                className="p-1 text-slate-600 hover:bg-slate-50"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Missing LaTeX engine banner */}
      {engineStatus && !engineStatus.available && (
        <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold">LaTeX Engine Not Detected</div>
            <p className="mt-0.5 text-[11px] text-amber-800">
              Install Tectonic, XeLaTeX, or LuaLaTeX (or set{" "}
              <code className="font-mono">DMW_TECTONIC_PATH</code>) to compile
              live PDFs.
            </p>
          </div>
        </div>
      )}

      {/* Global compiler diagnostics */}
      {globalDiagnostics.length > 0 && activeTab !== "tex" && (
        <div className="space-y-1 border-b border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
          {globalDiagnostics.map((d, i) => (
            <div key={i}>
              <span className="font-medium">{d.message}</span>
              {d.hint && (
                <div className="text-[11px] text-rose-700">{d.hint}</div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Main Preview Body */}
      <div className="flex-1 overflow-auto p-4">
        {activeTab === "tex" ? (
          <pre className="tex-code-surface min-h-full overflow-x-auto rounded-lg border border-slate-200 bg-slate-900 p-4 font-mono text-[11px] leading-relaxed text-slate-100">
            {compileResult?.tex_source || "% No LaTeX output generated yet."}
          </pre>
        ) : renderError ? (
          <div className="rounded-lg border border-rose-200 bg-white p-4 text-xs text-rose-700">
            {renderError}
          </div>
        ) : preview?.pdf_base64 ? (
          <div className="flex justify-center">
            <canvas
              ref={canvasRef}
              className="pdf-paper-surface rounded border border-slate-300 bg-white shadow-md"
            />
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/70 p-8 text-center">
            <FileText className="h-8 w-8 text-slate-300" />
            <p className="mt-3 text-xs font-medium text-slate-600">
              {compiling
                ? "Compiling worksheet PDF..."
                : "No compiled PDF available yet."}
            </p>
            <p className="mt-1 max-w-xs text-[11px] text-slate-400">
              Switch to the <strong>LaTeX (.tex)</strong> tab to inspect the
              generated source, or install Tectonic / XeLaTeX for live PDF
              preview.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
