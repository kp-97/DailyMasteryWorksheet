import {
  CheckCircle2,
  FileArchive,
  FileCode2,
  FileJson,
  FileText,
  FolderOutput,
  KeyRound,
  Printer,
} from "lucide-react";
import type { ExportMode, WorksheetDocument } from "../../types/worksheet";
import type {
  AnswerKeyStyle,
  ExportStatusMessage,
  RunExportOptions,
} from "./useExportActions";

interface ExportOptionCardsProps {
  doc: WorksheetDocument;
  currentMode: ExportMode;
  busyKey: string | null;
  answerKeyStyle: AnswerKeyStyle;
  onAnswerKeyStyleChange: (style: AnswerKeyStyle) => void;
  bothAnswerKeyStyle: AnswerKeyStyle;
  onBothAnswerKeyStyleChange: (style: AnswerKeyStyle) => void;
  bothFillable: boolean;
  onBothFillableChange: (fillable: boolean) => void;
  statusMessage: ExportStatusMessage | null;
  onRunExport: (opts: RunExportOptions) => void;
  onRunExportBoth: () => void;
  onRunExportZip: () => void;
  onRunExportDmwJson: () => void;
}

export function ExportOptionCards({
  doc,
  currentMode,
  busyKey,
  answerKeyStyle,
  onAnswerKeyStyleChange,
  bothAnswerKeyStyle,
  onBothAnswerKeyStyleChange,
  bothFillable,
  onBothFillableChange,
  statusMessage,
  onRunExport,
  onRunExportBoth,
  onRunExportZip,
  onRunExportDmwJson,
}: ExportOptionCardsProps) {
  return (
    <div className="max-h-[75vh] space-y-2.5 overflow-y-auto p-5">
      <div className="rounded-lg border border-slate-300 bg-slate-50/70 p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <FolderOutput className="mt-0.5 h-4 w-4 shrink-0 text-slate-800" />
            <div>
              <div className="text-xs font-semibold text-slate-900">
                Both PDFs (Student + Educator / Answers)
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Export Student PDF and Educator or Answers PDF into one folder
                in a single click.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={onRunExportBoth}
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
              onClick={() => onBothFillableChange(true)}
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
              onClick={() => onBothFillableChange(false)}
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
            <span className="text-[11px] text-slate-500">Answers:</span>
            <button
              type="button"
              onClick={() => onBothAnswerKeyStyleChange("answer_key_inline")}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                bothAnswerKeyStyle === "answer_key_inline"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-200/70 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Educator (Inline)
            </button>
            <button
              type="button"
              onClick={() => onBothAnswerKeyStyleChange("answer_key_appendix")}
              className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                bothAnswerKeyStyle === "answer_key_appendix"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-200/70 text-slate-600 hover:bg-slate-200"
              }`}
            >
              Answers PDF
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
            onRunExport({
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
            onRunExport({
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
                Educator / Answers PDF
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Export questions with inline answers, or an answers-only PDF.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() =>
              onRunExport({
                key: "key",
                mode: answerKeyStyle,
                interactiveForms: false,
                format: "pdf",
                suffix:
                  answerKeyStyle === "answer_key_inline"
                    ? "educator-inline"
                    : "answers",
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
            onClick={() => onAnswerKeyStyleChange("answer_key_inline")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              answerKeyStyle === "answer_key_inline"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Educator PDF (Inline Answers)
          </button>
          <button
            type="button"
            onClick={() => onAnswerKeyStyleChange("answer_key_appendix")}
            className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
              answerKeyStyle === "answer_key_appendix"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Answers PDF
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
            onRunExport({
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
              Portable archive with worksheet.tex, worksheet.dmw.json, and local
              assets for Overleaf or archiving.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busyKey !== null}
          onClick={onRunExportZip}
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
              Editable canonical worksheet file for backups or sharing with
              colleagues.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busyKey !== null}
          onClick={onRunExportDmwJson}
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
  );
}
