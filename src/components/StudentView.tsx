import { useEffect, useMemo, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Grid3X3,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  PenLine,
  RefreshCw,
  RotateCcw,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useWorksheetStore } from "../store/useWorksheetStore";
import { MathText } from "./MathText";
import {
  buildAnswerMap,
  calculateTotalPoints,
  countQuestions,
  getPartLabel,
  getWorkspaceRows,
  hasMathSyntax,
  resolveWorkspace,
} from "../lib/studentMode";
import type {
  AnswerBlock,
  DefinitionBlock,
  DiagramBlock,
  Difficulty,
  ExplanationBlock,
  QuestionBlock,
  SectionBlock,
  WorkspaceConfig,
} from "../types/worksheet";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

type StudentViewMode = "interactive" | "pdf";

interface StudentHeaderValues {
  name: string;
  date: string;
  className: string;
}

const EMPTY_HEADER: StudentHeaderValues = {
  name: "",
  date: "",
  className: "",
};

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function difficultyBadgeClasses(difficulty: Difficulty): string {
  switch (difficulty) {
    case "foundational":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "standard":
      return "bg-sky-50 text-sky-700 ring-sky-200";
    case "challenge":
      return "bg-amber-50 text-amber-800 ring-amber-200";
  }
}

function difficultyLabel(difficulty: Difficulty): string {
  return difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
}

interface ResponseInputProps {
  id: string;
  workspace: WorkspaceConfig;
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}

function ResponseInput({
  id,
  workspace,
  value,
  onChange,
  ariaLabel,
}: ResponseInputProps) {
  if (workspace.kind === "none") {
    return null;
  }

  const showPreview = hasMathSyntax(value);
  const rows = getWorkspaceRows(workspace);

  return (
    <div className="mt-3 space-y-2">
      {workspace.kind === "short_answer" ? (
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
          placeholder="Type your answer (use $...$ for math)..."
          className="w-full rounded-lg border border-slate-300 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
        />
      ) : workspace.kind === "grid" ? (
        <div className="overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-slate-500 focus-within:ring-2 focus-within:ring-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/80 px-3 py-1 text-[11px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Grid3X3 className="h-3 w-3 text-slate-400" />
              Grid workspace
            </span>
            <span className="text-[10px] text-slate-400">
              Supports $...$ LaTeX math
            </span>
          </div>
          <textarea
            id={id}
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label={ariaLabel}
            placeholder="Show your working, coordinates, or notes here (use $...$ for math)..."
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(148, 163, 184, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.16) 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
            className="block w-full resize-y bg-white px-3.5 py-2.5 text-sm leading-6 text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
      ) : workspace.kind === "lined" ? (
        <textarea
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
          placeholder="Write your working here (use $...$ for math)..."
          style={{
            backgroundImage:
              "repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(148, 163, 184, 0.25) 27px, rgba(148, 163, 184, 0.25) 28px)",
            backgroundPosition: "0 8px",
          }}
          className="block w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm leading-7 text-slate-900 placeholder:text-slate-400 transition focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
        />
      ) : (
        <textarea
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
          placeholder="Show your working here (use $...$ for math)..."
          className="block w-full resize-y rounded-lg border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition focus:border-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
        />
      )}

      {showPreview && (
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 px-3.5 py-2">
          <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-600">
            <Sparkles className="h-3 w-3" />
            Math Preview
          </div>
          <div className="text-sm text-slate-800">
            <MathText text={value} />
          </div>
        </div>
      )}
    </div>
  );
}

function StudentPdfCanvas() {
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
              className="rounded-md border border-slate-300 bg-white shadow-md"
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

export function StudentView() {
  const activeDoc = useWorksheetStore((s) => s.activeDoc);
  const summaries = useWorksheetStore((s) => s.summaries);
  const selectWorksheet = useWorksheetStore((s) => s.selectWorksheet);
  const exportMode = useWorksheetStore((s) => s.exportMode);
  const setExportMode = useWorksheetStore((s) => s.setExportMode);

  const [viewMode, setViewMode] = useState<StudentViewMode>("interactive");
  const [studentHeader, setStudentHeader] =
    useState<StudentHeaderValues>(EMPTY_HEADER);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<
    Record<string, boolean>
  >({});

  // Reset per-worksheet interactive state when switching to a different worksheet
  const docId = activeDoc?.id ?? null;
  useEffect(() => {
    setStudentHeader(EMPTY_HEADER);
    setResponses({});
    setRevealedAnswers({});
  }, [docId]);

  // Guarantee Student PDF never leaks an Answer Key mode
  useEffect(() => {
    if (viewMode === "pdf" && exportMode !== "student") {
      setExportMode("student");
    }
  }, [viewMode, exportMode, setExportMode]);

  const answerMap = useMemo(
    () => (activeDoc ? buildAnswerMap(activeDoc.blocks) : new Map()),
    [activeDoc]
  );

  const totalPoints = useMemo(
    () => (activeDoc ? calculateTotalPoints(activeDoc.blocks) : 0),
    [activeDoc]
  );

  const totalQuestions = useMemo(
    () => (activeDoc ? countQuestions(activeDoc.blocks) : 0),
    [activeDoc]
  );

  const hasAnyProgress =
    studentHeader.name.trim().length > 0 ||
    studentHeader.date.trim().length > 0 ||
    studentHeader.className.trim().length > 0 ||
    Object.values(responses).some((v) => v.trim().length > 0) ||
    Object.values(revealedAnswers).some(Boolean);

  function handleResetResponses() {
    setStudentHeader(EMPTY_HEADER);
    setResponses({});
    setRevealedAnswers({});
  }

  function toggleRevealAnswer(questionId: string) {
    setRevealedAnswers((prev) => ({
      ...prev,
      [questionId]: !prev[questionId],
    }));
  }

  function setResponse(key: string, value: string) {
    setResponses((prev) => ({ ...prev, [key]: value }));
  }

  const accentColor = activeDoc?.layout.accent_color || "#1e3a8a";

  // Pre-compute 1-based question numbering for each question block id
  const questionNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeDoc) return map;
    let count = 0;
    for (const block of activeDoc.blocks) {
      if (block.type === "question") {
        count += 1;
        map.set(block.id, count);
      }
    }
    return map;
  }, [activeDoc]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-50">
      {/* Subtle Student Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {summaries.length > 0 && (
            <label className="flex min-w-0 items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="sr-only">Select worksheet</span>
              <select
                value={activeDoc?.id ?? ""}
                onChange={(e) => {
                  if (e.target.value) {
                    void selectWorksheet(e.target.value);
                  }
                }}
                className="max-w-[260px] truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 transition hover:border-slate-300 focus:border-slate-400 focus:bg-white focus:outline-none sm:max-w-[340px]"
              >
                {summaries.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title || "Untitled Worksheet"}
                    {item.subject ? ` — ${item.subject}` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Interactive vs Student PDF segmented toggle */}
          <div
            role="tablist"
            aria-label="Student view mode"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100/90 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "interactive"}
              onClick={() => setViewMode("interactive")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === "interactive"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              Interactive Worksheet
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "pdf"}
              onClick={() => setViewMode("pdf")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === "pdf"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Student PDF
            </button>
          </div>

          {viewMode === "interactive" && (
            <button
              type="button"
              onClick={handleResetResponses}
              disabled={!hasAnyProgress}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset Responses</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {!activeDoc ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <BookOpen className="h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            No worksheet selected.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Switch to Educator mode to create your first worksheet.
          </p>
        </div>
      ) : viewMode === "pdf" ? (
        <StudentPdfCanvas />
      ) : (
        <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-6">
          <article className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
            {/* Accent top bar */}
            <div
              className="h-1.5 w-full"
              style={{ backgroundColor: accentColor }}
            />

            <div className="px-6 py-8 sm:px-10 sm:py-10">
              {/* Worksheet Header */}
              <header className="border-b border-slate-200 pb-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {activeDoc.metadata.subject && (
                    <span
                      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: `${accentColor}14`,
                        color: accentColor,
                      }}
                    >
                      {activeDoc.metadata.subject}
                    </span>
                  )}
                  {activeDoc.metadata.date && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {activeDoc.metadata.date}
                    </span>
                  )}
                  {activeDoc.metadata.duration && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {activeDoc.metadata.duration}
                    </span>
                  )}
                  {totalQuestions > 0 && (
                    <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                      {totalQuestions}{" "}
                      {totalQuestions === 1 ? "question" : "questions"}
                      {totalPoints > 0 ? ` · ${totalPoints} pts` : ""}
                    </span>
                  )}
                </div>

                <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  {activeDoc.metadata.title || "Untitled Worksheet"}
                </h1>

                {activeDoc.metadata.subtitle && (
                  <p className="mt-1.5 text-sm text-slate-600">
                    <MathText text={activeDoc.metadata.subtitle} />
                  </p>
                )}

                {/* Fillable Student Header */}
                {activeDoc.metadata.show_student_header && (
                  <div className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-3">
                    <label className="block">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Name
                      </span>
                      <input
                        type="text"
                        value={studentHeader.name}
                        onChange={(e) =>
                          setStudentHeader((prev) => ({
                            ...prev,
                            name: e.target.value,
                          }))
                        }
                        placeholder="Your full name"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Date
                      </span>
                      <input
                        type="text"
                        value={studentHeader.date}
                        onChange={(e) =>
                          setStudentHeader((prev) => ({
                            ...prev,
                            date: e.target.value,
                          }))
                        }
                        placeholder="YYYY-MM-DD"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Class
                      </span>
                      <input
                        type="text"
                        value={studentHeader.className}
                        onChange={(e) =>
                          setStudentHeader((prev) => ({
                            ...prev,
                            className: e.target.value,
                          }))
                        }
                        placeholder="Class / Period"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {/* Instructions */}
                {activeDoc.metadata.instructions && (
                  <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">
                    <span className="mr-1.5 font-semibold text-slate-900">
                      Instructions:
                    </span>
                    <MathText text={activeDoc.metadata.instructions} />
                  </div>
                )}
              </header>

              {/* Worksheet Blocks */}
              <div className="mt-8 space-y-7">
                {activeDoc.blocks.map((block) => {
                  let rendered: React.ReactNode = null;
                  switch (block.type) {
                    case "section":
                      rendered = (
                        <StudentSectionBlock
                          block={block}
                          accentColor={accentColor}
                        />
                      );
                      break;
                    case "definition":
                      rendered = (
                        <StudentDefinitionBlock
                          block={block}
                          accentColor={accentColor}
                        />
                      );
                      break;
                    case "explanation":
                      rendered = <StudentExplanationBlock block={block} />;
                      break;
                    case "diagram":
                      rendered = (
                        <StudentDiagramBlock
                          block={block}
                          onSwitchToPdf={() => setViewMode("pdf")}
                        />
                      );
                      break;
                    case "question": {
                      const number = questionNumberMap.get(block.id) ?? 1;
                      const linkedAnswer = answerMap.get(block.id) ?? null;
                      const isRevealed = Boolean(revealedAnswers[block.id]);
                      rendered = (
                        <StudentQuestionBlock
                          block={block}
                          number={number}
                          accentColor={accentColor}
                          responses={responses}
                          onChangeResponse={setResponse}
                          linkedAnswer={linkedAnswer}
                          isRevealed={isRevealed}
                          onToggleReveal={() => toggleRevealAnswer(block.id)}
                        />
                      );
                      break;
                    }
                    case "answer":
                      // Answer blocks are hidden by default in Student Mode;
                      // linked answers are revealed per-question via "Check Answer".
                      return null;
                  }

                  return (
                    <div
                      key={block.id}
                      className={
                        block.page_break_before
                          ? "print:break-before-page"
                          : undefined
                      }
                    >
                      {block.page_break_before && (
                        <div
                          aria-label="Page Break"
                          className="mb-6 flex items-center gap-3 text-[10px] font-medium uppercase tracking-widest text-slate-400 print:hidden"
                        >
                          <div className="flex-1 border-t border-dashed border-slate-300" />
                          <span>Page Break</span>
                          <div className="flex-1 border-t border-dashed border-slate-300" />
                        </div>
                      )}
                      {rendered}
                    </div>
                  );
                })}

                {activeDoc.blocks.filter((b) => b.type !== "answer").length ===
                  0 && (
                  <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-sm text-slate-400">
                    This worksheet has no student-facing blocks yet.
                  </div>
                )}
              </div>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}

function StudentSectionBlock({
  block,
  accentColor,
}: {
  block: SectionBlock;
  accentColor: string;
}) {
  return (
    <section className="pt-2">
      <div className="flex items-center gap-3">
        <h2
          className="text-lg font-bold tracking-tight"
          style={{ color: accentColor }}
        >
          <MathText text={block.title || "Untitled Section"} />
        </h2>
        <div className="h-px flex-1 bg-slate-200" />
      </div>
      {block.description && (
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          <MathText text={block.description} />
        </p>
      )}
    </section>
  );
}

function StudentDefinitionBlock({
  block,
  accentColor,
}: {
  block: DefinitionBlock;
  accentColor: string;
}) {
  return (
    <div
      className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-5"
      style={{ borderLeftWidth: "4px", borderLeftColor: accentColor }}
    >
      <div
        className="text-[11px] font-semibold uppercase tracking-wider"
        style={{ color: accentColor }}
      >
        Definition
      </div>
      <h3 className="mt-1 text-base font-semibold text-slate-900">
        <MathText text={block.term} />
      </h3>
      <div className="mt-2 text-sm leading-relaxed text-slate-800">
        <MathText text={block.statement} />
      </div>

      {block.intuition && (
        <div className="mt-3 rounded-lg bg-white/90 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-200/70">
          <span className="mr-1.5 font-semibold text-slate-800">
            Intuition:
          </span>
          <MathText text={block.intuition} />
        </div>
      )}

      {block.notation.length > 0 && (
        <div className="mt-3 border-t border-slate-200/80 pt-3">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Notation
          </div>
          <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {block.notation.map((item, idx) => (
              <div
                key={idx}
                className="flex items-baseline gap-2 rounded-md bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-200/70"
              >
                <dt className="shrink-0 font-semibold text-slate-900">
                  <MathText text={item.symbol} />
                </dt>
                <dd className="text-slate-600">
                  <MathText text={item.meaning} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

function StudentExplanationBlock({ block }: { block: ExplanationBlock }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-2xs">
      {block.title && (
        <h3 className="text-base font-semibold text-slate-900">
          <MathText text={block.title} />
        </h3>
      )}
      {block.body && (
        <div className="mt-2 text-sm leading-relaxed text-slate-700">
          <MathText text={block.body} />
        </div>
      )}

      {block.steps.length > 0 && (
        <ol className="mt-3 space-y-2 pl-5 text-sm leading-relaxed text-slate-800 list-decimal">
          {block.steps.map((step, idx) => (
            <li key={idx} className="pl-1">
              <MathText text={step} />
            </li>
          ))}
        </ol>
      )}

      {block.callout && block.callout.text && (
        <div
          className={`mt-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
            block.callout.kind === "pitfall"
              ? "border-amber-200 bg-amber-50/70 text-amber-950"
              : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
          }`}
        >
          {block.callout.kind === "pitfall" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          ) : (
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <div>
            <span className="mr-1.5 font-semibold uppercase tracking-wide">
              {block.callout.kind === "pitfall" ? "Common Pitfall:" : "Tip:"}
            </span>
            <MathText text={block.callout.text} />
          </div>
        </div>
      )}
    </div>
  );
}

function StudentDiagramBlock({
  block,
  onSwitchToPdf,
}: {
  block: DiagramBlock;
  onSwitchToPdf: () => void;
}) {
  const alignClass =
    block.alignment === "left"
      ? "mr-auto"
      : block.alignment === "right"
        ? "ml-auto"
        : "mx-auto";

  const widthPct = Math.min(Math.max(block.width_fraction || 0.8, 0.3), 1) * 100;
  const isRenderableImage =
    block.kind === "image" &&
    (block.source.startsWith("data:image/") ||
      block.source.startsWith("http://") ||
      block.source.startsWith("https://"));

  return (
    <figure className={`${alignClass}`} style={{ width: `${widthPct}%` }}>
      {isRenderableImage ? (
        <img
          src={block.source}
          alt={block.alt_text || block.caption || "Worksheet diagram"}
          className="w-full rounded-xl border border-slate-200 bg-white object-contain p-2"
        />
      ) : (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center">
          <ImageIcon className="h-7 w-7 text-slate-400" />
          <p className="mt-2 text-xs font-semibold text-slate-700">
            {block.kind === "tikz"
              ? "TikZ Mathematical Figure"
              : block.kind === "svg"
                ? "Vector Diagram"
                : "Diagram Figure"}
          </p>
          {block.alt_text && (
            <p className="mt-1 max-w-md text-xs text-slate-500">
              {block.alt_text}
            </p>
          )}
          <button
            type="button"
            onClick={onSwitchToPdf}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <FileText className="h-3 w-3" />
            View rendered figure in Student PDF
          </button>
        </div>
      )}
      {block.caption && (
        <figcaption className="mt-2 text-center text-xs text-slate-500">
          <MathText text={block.caption} />
        </figcaption>
      )}
    </figure>
  );
}

interface StudentQuestionBlockProps {
  block: QuestionBlock;
  number: number;
  accentColor: string;
  responses: Record<string, string>;
  onChangeResponse: (key: string, value: string) => void;
  linkedAnswer: AnswerBlock | null;
  isRevealed: boolean;
  onToggleReveal: () => void;
}

function StudentQuestionBlock({
  block,
  number,
  accentColor,
  responses,
  onChangeResponse,
  linkedAnswer,
  isRevealed,
  onToggleReveal,
}: StudentQuestionBlockProps) {
  const hasParts = block.parts.length > 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
      {/* Question Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold text-white"
            style={{ backgroundColor: accentColor }}
          >
            Question {number}
          </span>
          {block.difficulty && (
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${difficultyBadgeClasses(
                block.difficulty
              )}`}
            >
              {difficultyLabel(block.difficulty)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {typeof block.points === "number" && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
              {block.points} {block.points === 1 ? "pt" : "pts"}
            </span>
          )}

          {linkedAnswer && (
            <button
              type="button"
              onClick={onToggleReveal}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                isRevealed
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {isRevealed ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Hide Answer
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Check Answer
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Prompt */}
      <div className="mt-3 text-sm leading-relaxed text-slate-900">
        <MathText text={block.prompt} />
      </div>

      {/* Sub-parts or Single Response Workspace */}
      {hasParts ? (
        <div className="mt-4 space-y-5 pl-1 sm:pl-2">
          {block.parts.map((part, idx) => {
            const label = getPartLabel(part.label, idx);
            const key = `${block.id}::part-${idx}`;
            const ws = resolveWorkspace(part.workspace, block.workspace);
            return (
              <div
                key={key}
                className="border-l-2 border-slate-200 pl-3.5 sm:pl-4"
              >
                <div className="flex items-baseline gap-2 text-sm leading-relaxed text-slate-900">
                  <span className="shrink-0 font-semibold text-slate-700">
                    ({label})
                  </span>
                  <div className="min-w-0 flex-1">
                    <MathText text={part.prompt} />
                  </div>
                </div>
                {block.fillable !== false && (
                  <ResponseInput
                    id={`resp-${key}`}
                    workspace={ws}
                    value={responses[key] ?? ""}
                    onChange={(val) => onChangeResponse(key, val)}
                    ariaLabel={`Question ${number} part ${label} response`}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        block.fillable !== false && (
          <ResponseInput
            id={`resp-${block.id}`}
            workspace={resolveWorkspace(null, block.workspace)}
            value={responses[block.id] ?? ""}
            onChange={(val) => onChangeResponse(block.id, val)}
            ariaLabel={`Question ${number} response`}
          />
        )
      )}

      {/* Revealed Worked Solution */}
      {linkedAnswer && isRevealed && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Worked Solution
          </div>

          {linkedAnswer.final_answer && (
            <div className="mt-2 rounded-lg bg-white px-3.5 py-2 text-sm text-slate-900 ring-1 ring-emerald-200/70">
              <span className="mr-1.5 font-semibold text-emerald-800">
                Answer:
              </span>
              <MathText text={linkedAnswer.final_answer} />
            </div>
          )}

          {linkedAnswer.steps.length > 0 && (
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-800">
              {linkedAnswer.steps.map((step, idx) => (
                <li key={idx} className="pl-1">
                  <MathText text={step} />
                </li>
              ))}
            </ol>
          )}

          {linkedAnswer.notes && (
            <p className="mt-3 border-t border-emerald-200/70 pt-2.5 text-xs leading-relaxed text-emerald-900">
              <span className="mr-1 font-semibold">Note:</span>
              <MathText text={linkedAnswer.notes} />
            </p>
          )}
        </div>
      )}
    </div>
  );
}
