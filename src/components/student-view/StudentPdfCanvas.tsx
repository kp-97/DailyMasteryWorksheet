import { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  RefreshCw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useWorksheetStore } from "../../store/useWorksheetStore";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function StudentPdfCanvas() {
  const preview = useWorksheetStore((s) => s.preview);
  const compiling = useWorksheetStore((s) => s.compiling);
  const engineStatus = useWorksheetStore((s) => s.engineStatus);
  const recompileNow = useWorksheetStore((s) => s.recompileNow);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(1.0);
  const [renderError, setRenderError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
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
  }, [pdfDoc, pageNum, zoom]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-100/80">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-4 py-2 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          {compiling ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-sky-200">
              <Loader2 className="h-3 w-3 animate-spin" />
              Compiling Student PDF...
            </span>
          ) : numPages > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
              <FileText className="h-3 w-3" />
              {numPages} {numPages === 1 ? "page" : "pages"}
            </span>
          ) : (
            <span className="text-[11px] text-slate-400">Student PDF</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {numPages > 0 && (
            <>
              <div className="inline-flex items-center rounded-md border border-slate-200 bg-white">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={pageNum <= 1}
                  onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                  className="p-1 text-slate-600 hover:bg-slate-50 disabled:opacity-30"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 font-mono text-[11px]">
                  {pageNum} / {numPages}
                </span>
                <button
                  type="button"
                  aria-label="Next page"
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
                  aria-label="Zoom out"
                  onClick={() =>
                    setZoom((z) => Math.max(0.5, +(z - 0.15).toFixed(2)))
                  }
                  className="p-1 text-slate-600 hover:bg-slate-50"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(1.0)}
                  className="px-2 font-mono text-[11px] hover:bg-slate-50"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() =>
                    setZoom((z) => Math.min(2.2, +(z + 0.15).toFixed(2)))
                  }
                  className="p-1 text-slate-600 hover:bg-slate-50"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}

          <button
            type="button"
            title="Refresh Student PDF"
            onClick={() => void recompileNow()}
            disabled={compiling}
            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${compiling ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      {engineStatus && !engineStatus.available && (
        <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <div className="font-semibold">PDF Preview Unavailable</div>
            <p className="mt-0.5 text-[11px] text-amber-800">
              No LaTeX engine was detected. Use the{" "}
              <strong>Interactive Worksheet</strong> view to complete this
              worksheet directly.
            </p>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-auto p-6">
        {renderError ? (
          <div className="mx-auto max-w-xl rounded-lg border border-rose-200 bg-white p-4 text-xs text-rose-700">
            {renderError}
          </div>
        ) : preview?.pdf_base64 ? (
          <div className="flex justify-center">
            <canvas
              ref={canvasRef}
              className="pdf-paper-surface rounded-md border border-slate-300 bg-white shadow-md"
            />
          </div>
        ) : (
          <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/80 p-8 text-center">
            <FileText className="h-8 w-8 text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-600">
              {compiling
                ? "Compiling Student PDF..."
                : "No compiled Student PDF available yet."}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              You can complete all questions right away in the{" "}
              <strong>Interactive Worksheet</strong> view.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
