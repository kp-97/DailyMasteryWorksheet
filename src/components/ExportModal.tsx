import { useState } from "react";
import {
  CheckCircle2,
  Download,
  FileArchive,
  FileCode2,
  FileJson,
  FileText,
  FolderOutput,
  KeyRound,
  Printer,
  X,
} from "lucide-react";
import {
  exportBothPdfsCmd,
  exportDmwJsonCmd,
  exportWorksheetCmd,
  exportZipBundleCmd,
} from "../lib/api";
import { isTauriRuntime } from "../lib/releases";
import { useWorksheetStore } from "../store/useWorksheetStore";
import type { ExportMode } from "../types/worksheet";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "worksheet"
  );
}

export function ExportModal({ open, onClose }: ExportModalProps) {
  const activeDoc = useWorksheetStore((s) => s.activeDoc);
  const currentMode = useWorksheetStore((s) => s.exportMode);
  const preview = useWorksheetStore((s) => s.preview);

  const [answerKeyStyle, setAnswerKeyStyle] = useState<
    "answer_key_inline" | "answer_key_appendix"
  >("answer_key_inline");
  const [bothAnswerKeyStyle, setBothAnswerKeyStyle] = useState<
    "answer_key_inline" | "answer_key_appendix"
  >("answer_key_inline");
  const [bothFillable, setBothFillable] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  if (!open || !activeDoc) return null;
  const doc = activeDoc;

  async function runExport(opts: {
    key: string;
    mode: ExportMode;
    interactiveForms: boolean;
    format: "pdf" | "tex";
    suffix: string;
  }) {
    setBusyKey(opts.key);
    setStatusMessage(null);
    const defaultFileName = `${slugify(doc.metadata.title)}-${opts.suffix}.${opts.format}`;

    try {
      if (isTauriRuntime()) {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const selectedPath = await save({
          defaultPath: defaultFileName,
          filters:
            opts.format === "pdf"
              ? [{ name: "PDF Document", extensions: ["pdf"] }]
              : [{ name: "LaTeX Source", extensions: ["tex"] }],
        });

        if (!selectedPath) {
          setBusyKey(null);
          return;
        }

        const savedPath = await exportWorksheetCmd({
          doc,
          mode: opts.mode,
          interactiveForms: opts.interactiveForms,
          format: opts.format,
          destinationPath: selectedPath,
        });

        setStatusMessage({
          kind: "success",
          text: `Saved to ${savedPath}`,
        });
      } else if (opts.format === "tex") {
        const blob = new Blob([preview?.result.tex_source ?? ""], {
          type: "application/x-tex;charset=utf-8",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = defaultFileName;
        a.click();
        URL.revokeObjectURL(url);
        setStatusMessage({
          kind: "success",
          text: `Downloaded ${defaultFileName}`,
        });
      } else {
        setStatusMessage({
          kind: "error",
          text: "PDF export requires the desktop app runtime (Tauri + LaTeX engine).",
        });
      }
    } catch (err) {
      setStatusMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Export failed.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function runExportBoth() {
    setBusyKey("both");
    setStatusMessage(null);

    try {
      if (!isTauriRuntime()) {
        setStatusMessage({
          kind: "error",
          text: "PDF export requires the desktop app runtime (Tauri + LaTeX engine).",
        });
        return;
      }

      const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
      const selectedDir = await openDialog({
        directory: true,
        multiple: false,
        title: "Choose folder for Student & Answer Key PDFs",
      });

      if (!selectedDir || Array.isArray(selectedDir)) {
        return;
      }

      const res = await exportBothPdfsCmd({
        doc,
        answerKeyMode: bothAnswerKeyStyle,
        interactiveForms: bothFillable,
        outputDir: selectedDir,
      });

      setStatusMessage({
        kind: "success",
        text: `Saved ${res.student_pdf_path} and ${res.answer_key_pdf_path}`,
      });
    } catch (err) {
      setStatusMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Export failed.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function runExportZip() {
    setBusyKey("zip");
    setStatusMessage(null);
    const defaultFileName = `${slugify(doc.metadata.title)}.zip`;

    try {
      if (!isTauriRuntime()) {
        setStatusMessage({
          kind: "error",
          text: ".zip bundle export requires the desktop app runtime (Tauri).",
        });
        return;
      }

      const { save } = await import("@tauri-apps/plugin-dialog");
      const selectedPath = await save({
        defaultPath: defaultFileName,
        filters: [{ name: "ZIP Archive", extensions: ["zip"] }],
      });

      if (!selectedPath) {
        return;
      }

      const savedPath = await exportZipBundleCmd({
        doc,
        mode: currentMode,
        interactiveForms: doc.layout.interactive_forms,
        destinationPath: selectedPath,
      });

      setStatusMessage({
        kind: "success",
        text: `Saved source bundle to ${savedPath}`,
      });
    } catch (err) {
      setStatusMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Export failed.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function runExportDmwJson() {
    setBusyKey("dmw_json");
    setStatusMessage(null);
    const defaultFileName = `${slugify(doc.metadata.title)}.dmw.json`;

    try {
      if (isTauriRuntime()) {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const selectedPath = await save({
          defaultPath: defaultFileName,
          filters: [
            { name: "DailyMasteryWorksheet", extensions: ["dmw.json", "json"] },
          ],
        });

        if (!selectedPath) {
          return;
        }

        const savedPath = await exportDmwJsonCmd(doc, selectedPath);
        setStatusMessage({
          kind: "success",
          text: `Saved portable worksheet to ${savedPath}`,
        });
      } else {
        await exportDmwJsonCmd(doc, defaultFileName);
        setStatusMessage({
          kind: "success",
          text: `Downloaded ${defaultFileName}`,
        });
      }
    } catch (err) {
      setStatusMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Export failed.",
      });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Export Worksheet
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-2.5 overflow-y-auto p-5">
          <div className="rounded-lg border border-slate-300 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <FolderOutput className="mt-0.5 h-4 w-4 shrink-0 text-slate-800" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Both PDFs (Student + Answer Key)
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Export student worksheet and answer key into one folder in a single click.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() => void runExportBoth()}
                className="shrink-0 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busyKey === "both" ? "Exporting..." : "Export Both"}
              </button>
            </div>
            <div className="mt-2.5 ml-7 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-500">Student:</span>
                <button
                  type="button"
                  onClick={() => setBothFillable(true)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    bothFillable
                      ? "bg-slate-900 text-white"
                      : "bg-slate-200/70 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Fillable
                </button>
                <button
                  type="button"
                  onClick={() => setBothFillable(false)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    !bothFillable
                      ? "bg-slate-900 text-white"
                      : "bg-slate-200/70 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Flat
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-slate-500">Key:</span>
                <button
                  type="button"
                  onClick={() => setBothAnswerKeyStyle("answer_key_inline")}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    bothAnswerKeyStyle === "answer_key_inline"
                      ? "bg-slate-900 text-white"
                      : "bg-slate-200/70 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Inline
                </button>
                <button
                  type="button"
                  onClick={() => setBothAnswerKeyStyle("answer_key_appendix")}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                    bothAnswerKeyStyle === "answer_key_appendix"
                      ? "bg-slate-900 text-white"
                      : "bg-slate-200/70 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Appendix
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5">
            <div className="flex items-start gap-3">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Fillable Student PDF
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Includes interactive AcroForm fields for typing answers digitally.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void runExport({
                  key: "fillable",
                  mode: "student",
                  interactiveForms: true,
                  format: "pdf",
                  suffix: "student-fillable",
                })
              }
              className="shrink-0 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {busyKey === "fillable" ? "Exporting..." : "Export PDF"}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5">
            <div className="flex items-start gap-3">
              <Printer className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Flat Print Student PDF
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Clean print-ready worksheet without interactive form widgets.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void runExport({
                  key: "flat",
                  mode: "student",
                  interactiveForms: false,
                  format: "pdf",
                  suffix: "student-print",
                })
              }
              className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {busyKey === "flat" ? "Exporting..." : "Export PDF"}
            </button>
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    Answer Key PDF
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Solutions rendered inline beneath questions or as an appendix.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busyKey !== null}
                onClick={() =>
                  void runExport({
                    key: "key",
                    mode: answerKeyStyle,
                    interactiveForms: false,
                    format: "pdf",
                    suffix:
                      answerKeyStyle === "answer_key_inline"
                        ? "answer-key-inline"
                        : "answer-key-appendix",
                  })
                }
                className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              >
                {busyKey === "key" ? "Exporting..." : "Export PDF"}
              </button>
            </div>
            <div className="mt-2.5 ml-7 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAnswerKeyStyle("answer_key_inline")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  answerKeyStyle === "answer_key_inline"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Inline
              </button>
              <button
                type="button"
                onClick={() => setAnswerKeyStyle("answer_key_appendix")}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  answerKeyStyle === "answer_key_appendix"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Appendix
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5">
            <div className="flex items-start gap-3">
              <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  LaTeX Source (.tex)
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Deterministic TeX source for the active preview mode.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() =>
                void runExport({
                  key: "tex",
                  mode: currentMode,
                  interactiveForms: doc.layout.interactive_forms,
                  format: "tex",
                  suffix: currentMode,
                })
              }
              className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {busyKey === "tex" ? "Saving..." : "Export .tex"}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5">
            <div className="flex items-start gap-3">
              <FileArchive className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  .zip Source Bundle (LaTeX + JSON + Assets)
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Portable archive with worksheet.tex, worksheet.dmw.json, and local assets for Overleaf or archiving.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void runExportZip()}
              className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {busyKey === "zip" ? "Archiving..." : "Export .zip"}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 p-3.5">
            <div className="flex items-start gap-3">
              <FileJson className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Portable Worksheet (.dmw.json)
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Editable canonical worksheet file for backups or sharing with colleagues.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busyKey !== null}
              onClick={() => void runExportDmwJson()}
              className="shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              {busyKey === "dmw_json" ? "Saving..." : "Export .dmw.json"}
            </button>
          </div>

          {statusMessage && (
            <div
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs ${
                statusMessage.kind === "success"
                  ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                  : "bg-rose-50 text-rose-800 ring-1 ring-rose-200"
              }`}
            >
              {statusMessage.kind === "success" && (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              )}
              <span className="break-all">{statusMessage.text}</span>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
