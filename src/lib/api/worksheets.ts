import { filterWorksheetSummaries } from "../libraryFilter";
import { isTauriRuntime } from "../releases";
import type { WorksheetDocument, WorksheetSummary } from "../../types/worksheet";
import { tauriInvoke } from "./invoke";
import { mockState, nowIso, toSummary } from "./mock";

export async function listWorksheets(
  query?: string,
  subject?: string,
  tag?: string
): Promise<WorksheetSummary[]> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetSummary[]>("list_worksheets", {
      query: query?.trim() || null,
      subject: subject?.trim() || null,
      tag: tag?.trim() || null,
    });
  }
  const sorted = [...mockState.worksheets]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(toSummary);
  return filterWorksheetSummaries(sorted, { query, subject, tag });
}

export async function getWorksheet(id: string): Promise<WorksheetDocument> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetDocument>("get_worksheet", { id });
  }
  const found = mockState.worksheets.find((w) => w.id === id);
  if (!found) throw new Error(`Worksheet '${id}' not found`);
  return structuredClone(found);
}

export async function createWorksheet(
  title?: string,
  subject?: string,
  withStarter = false
): Promise<WorksheetDocument> {
  const cleanTitle = title ?? "";
  const cleanSubject = subject ?? "";
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetDocument>("create_worksheet", {
      title: cleanTitle,
      subject: cleanSubject,
      withStarter,
    });
  }
  const ts = nowIso();
  const doc: WorksheetDocument = {
    id: `ws_${Math.random().toString(36).slice(2, 10)}`,
    revision: 1,
    created_at: ts,
    updated_at: ts,
    metadata: {
      title: cleanTitle,
      subtitle: null,
      subject: cleanSubject,
      tags: [],
      author: null,
      date: null,
      show_student_header: true,
      duration: null,
      instructions: null,
    },
    layout: {
      preset: "clean_mastery",
      paper_size: "a4",
      font_size_pt: 11,
      margin_mm: 18,
      accent_color: "slate_blue",
      interactive_forms: true,
      print_grayscale_safe: true,
    },
    blocks: withStarter
      ? [
          {
            type: "section",
            id: "sec_01",
            title: "Practice Problems",
            description: null,
            page_break_before: false,
          },
          {
            type: "question",
            id: "q_01",
            prompt: "Solve for $x$: $2x + 5 = 17$.",
            parts: [],
            difficulty: "foundational",
            points: 2,
            workspace: { kind: "short_answer", height_mm: 16, lines: null },
            fillable: true,
          },
        ]
      : [],
  };
  mockState.worksheets = [doc, ...mockState.worksheets];
  return structuredClone(doc);
}

export async function duplicateWorksheet(id: string): Promise<WorksheetDocument> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetDocument>("duplicate_worksheet", { id });
  }
  const orig = mockState.worksheets.find((w) => w.id === id);
  if (!orig) throw new Error(`Worksheet '${id}' not found`);
  const ts = nowIso();
  const copy: WorksheetDocument = {
    ...structuredClone(orig),
    id: `ws_${Math.random().toString(36).slice(2, 10)}`,
    revision: 1,
    created_at: ts,
    updated_at: ts,
    metadata: {
      ...orig.metadata,
      title: `${orig.metadata.title} (Copy)`,
    },
  };
  mockState.worksheets = [copy, ...mockState.worksheets];
  return structuredClone(copy);
}

export async function deleteWorksheet(id: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke<void>("delete_worksheet", { id });
    return;
  }
  mockState.worksheets = mockState.worksheets.filter((w) => w.id !== id);
  mockState.worksheetFolders.delete(id);
}

export async function saveWorksheet(
  doc: WorksheetDocument
): Promise<WorksheetDocument> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetDocument>("save_worksheet", { doc });
  }
  const updated: WorksheetDocument = {
    ...structuredClone(doc),
    revision: doc.revision + 1,
    updated_at: nowIso(),
  };
  const idx = mockState.worksheets.findIndex((w) => w.id === doc.id);
  if (idx >= 0) {
    mockState.worksheets[idx] = updated;
  } else {
    mockState.worksheets = [updated, ...mockState.worksheets];
  }
  return structuredClone(updated);
}

export async function exportDmwJsonCmd(
  doc: WorksheetDocument,
  destinationPath: string
): Promise<string> {
  if (isTauriRuntime()) {
    return tauriInvoke<string>("export_dmw_json_cmd", {
      doc,
      destinationPath,
    });
  }
  if (typeof document !== "undefined" && typeof URL !== "undefined") {
    const json = JSON.stringify(doc, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = destinationPath;
    a.click();
    URL.revokeObjectURL(url);
  }
  return destinationPath;
}

export async function importDmwJsonCmd(
  sourcePath: string
): Promise<WorksheetDocument> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetDocument>("import_dmw_json_cmd", {
      sourcePath,
    });
  }
  let parsed: WorksheetDocument;
  try {
    parsed = JSON.parse(sourcePath) as WorksheetDocument;
  } catch {
    throw new Error(
      "Invalid .dmw.json content. Provide a valid portable worksheet JSON file."
    );
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !parsed.metadata ||
    !Array.isArray(parsed.blocks)
  ) {
    throw new Error("Invalid .dmw.json file: missing required worksheet fields.");
  }
  const ts = nowIso();
  const idExists =
    !parsed.id || mockState.worksheets.some((w) => w.id === parsed.id);
  const imported: WorksheetDocument = {
    ...structuredClone(parsed),
    id: idExists ? `ws_${Math.random().toString(36).slice(2, 10)}` : parsed.id,
    revision: idExists ? 1 : parsed.revision ?? 1,
    created_at: idExists ? ts : parsed.created_at ?? ts,
    updated_at: idExists ? ts : parsed.updated_at ?? ts,
  };
  mockState.worksheets = [imported, ...mockState.worksheets];
  return structuredClone(imported);
}
