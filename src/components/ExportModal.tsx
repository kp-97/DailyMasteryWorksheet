import { Download, X } from "lucide-react";
import { useWorksheetStore } from "../store/useWorksheetStore";
import { ExportOptionCards } from "./export/ExportOptionCards";
import { useExportActions } from "./export/useExportActions";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export function ExportModal({ open, onClose }: ExportModalProps) {
  const activeDoc = useWorksheetStore((s) => s.activeDoc);
  const currentMode = useWorksheetStore((s) => s.exportMode);
  const preview = useWorksheetStore((s) => s.preview);

  const {
    answerKeyStyle,
    setAnswerKeyStyle,
    bothAnswerKeyStyle,
    setBothAnswerKeyStyle,
    bothFillable,
    setBothFillable,
    busyKey,
    statusMessage,
    runExport,
    runExportBoth,
    runExportZip,
    runExportDmwJson,
  } = useExportActions(activeDoc, currentMode, preview);

  if (!open || !activeDoc) return null;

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

        <ExportOptionCards
          doc={activeDoc}
          currentMode={currentMode}
          busyKey={busyKey}
          answerKeyStyle={answerKeyStyle}
          onAnswerKeyStyleChange={setAnswerKeyStyle}
          bothAnswerKeyStyle={bothAnswerKeyStyle}
          onBothAnswerKeyStyleChange={setBothAnswerKeyStyle}
          bothFillable={bothFillable}
          onBothFillableChange={setBothFillable}
          statusMessage={statusMessage}
          onRunExport={(opts) => void runExport(opts)}
          onRunExportBoth={() => void runExportBoth()}
          onRunExportZip={() => void runExportZip()}
          onRunExportDmwJson={() => void runExportDmwJson()}
        />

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
