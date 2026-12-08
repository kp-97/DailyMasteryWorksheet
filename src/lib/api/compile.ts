import { isTauriRuntime } from "../releases";
import type {
  CompiledPreview,
  ExportBothResult,
  ExportMode,
  WorksheetDocument,
} from "../../types/worksheet";
import { tauriInvoke } from "./invoke";
import { generateMockTex } from "./mock";

export async function compileWorksheetCmd(
  doc: WorksheetDocument,
  mode: ExportMode,
  interactiveForms?: boolean
): Promise<CompiledPreview> {
  if (isTauriRuntime()) {
    return tauriInvoke<CompiledPreview>("compile_worksheet_cmd", {
      doc,
      mode,
      interactiveForms: interactiveForms ?? doc.layout.interactive_forms,
    });
  }
  const interactive = interactiveForms ?? doc.layout.interactive_forms;
  const texSource = generateMockTex(doc, mode, interactive);
  return {
    pdf_base64: null,
    result: {
      ok: false,
      tex_path: null,
      pdf_path: null,
      tex_source: texSource,
      page_count: null,
      acroform_field_count: interactive
        ? doc.blocks.filter((b) => b.type === "question" && b.fillable).length
        : 0,
      engine_used: null,
      cached: false,
      diagnostics: [
        {
          block_id: null,
          severity: "warning",
          message:
            "PDF rendering is unavailable in browser preview mode. Switch to the LaTeX (.tex) tab or run the Tauri desktop app.",
          tex_line: null,
          hint: "Run `npm run tauri dev` to enable Tectonic/XeLaTeX compilation.",
        },
      ],
    },
  };
}

export async function exportWorksheetCmd(params: {
  doc: WorksheetDocument;
  mode: ExportMode;
  interactiveForms: boolean;
  format: "pdf" | "tex";
  destinationPath: string;
}): Promise<string> {
  if (isTauriRuntime()) {
    return tauriInvoke<string>("export_worksheet_cmd", {
      doc: params.doc,
      mode: params.mode,
      format: params.format,
      interactiveForms: params.interactiveForms,
      destinationPath: params.destinationPath,
    });
  }
  return params.destinationPath;
}

export async function exportBothPdfsCmd(params: {
  doc: WorksheetDocument;
  answerKeyMode: ExportMode;
  interactiveForms: boolean;
  outputDir: string;
}): Promise<ExportBothResult> {
  if (isTauriRuntime()) {
    return tauriInvoke<ExportBothResult>("export_both_pdfs_cmd", {
      doc: params.doc,
      answerKeyMode: params.answerKeyMode,
      interactiveForms: params.interactiveForms,
      outputDir: params.outputDir,
    });
  }
  const slug =
    params.doc.metadata.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "worksheet";
  const dir = params.outputDir.replace(/[\\/]+$/, "");
  return {
    student_pdf_path: `${dir}/${slug}-student.pdf`,
    answer_key_pdf_path: `${dir}/${slug}-answer-key.pdf`,
  };
}

export async function exportZipBundleCmd(params: {
  doc: WorksheetDocument;
  mode: ExportMode;
  interactiveForms: boolean;
  destinationPath: string;
}): Promise<string> {
  if (isTauriRuntime()) {
    return tauriInvoke<string>("export_zip_bundle_cmd", {
      doc: params.doc,
      mode: params.mode,
      interactiveForms: params.interactiveForms,
      destinationPath: params.destinationPath,
    });
  }
  return params.destinationPath;
}
