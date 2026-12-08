import { useState } from "react";
import {
  exportBothPdfsCmd,
  exportDmwJsonCmd,
  exportWorksheetCmd,
  exportZipBundleCmd,
} from "../../lib/api";
import { isTauriRuntime } from "../../lib/releases";
import type {
  CompiledPreview,
  ExportMode,
  WorksheetDocument,
} from "../../types/worksheet";

export type AnswerKeyStyle = "answer_key_inline" | "answer_key_appendix";

export interface ExportStatusMessage {
  kind: "success" | "error";
  text: string;
}

export interface RunExportOptions {
  key: string;
  mode: ExportMode;
  interactiveForms: boolean;
  format: "pdf" | "tex";
  suffix: string;
}

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "worksheet"
  );
}

export function useExportActions(
  activeDoc: WorksheetDocument | null,
  currentMode: ExportMode,
  preview: CompiledPreview | null
) {
  const [answerKeyStyle, setAnswerKeyStyle] =
    useState<AnswerKeyStyle>("answer_key_inline");
  const [bothAnswerKeyStyle, setBothAnswerKeyStyle] =
    useState<AnswerKeyStyle>("answer_key_inline");
  const [bothFillable, setBothFillable] = useState<boolean>(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] =
    useState<ExportStatusMessage | null>(null);

  async function runExport(opts: RunExportOptions) {
    if (!activeDoc) return;
    const doc = activeDoc;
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
    if (!activeDoc) return;
    const doc = activeDoc;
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
    if (!activeDoc) return;
    const doc = activeDoc;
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
    if (!activeDoc) return;
    const doc = activeDoc;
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

  return {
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
  };
}
