import { isTauriRuntime } from "./releases";
import type {
  AppInfo,
  CompiledPreview,
  EngineStatus,
  ExportMode,
  McpConfigInfo,
  WorksheetDocument,
  WorksheetSummary,
} from "../types/worksheet";

async function tauriInvoke<T>(
  cmd: string,
  args?: Record<string, unknown>
): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

// ---------------------------------------------------------------------------
// In-memory mock fallback for browser preview outside Tauri
// ---------------------------------------------------------------------------

const nowIso = () => new Date().toISOString();

function createSeedWorksheet(): WorksheetDocument {
  const ts = nowIso();
  return {
    id: "ws_sample_calc_01",
    revision: 1,
    created_at: ts,
    updated_at: ts,
    metadata: {
      title: "Integration by Parts & Substitution",
      subtitle: "Daily Mastery Check #4",
      subject: "Calculus II",
      tags: ["calculus", "integration", "mastery"],
      author: "Mathematics Department",
      date: new Date().toISOString().slice(0, 10),
      show_student_header: true,
      duration: "25 min",
      instructions:
        "Show all intermediate steps clearly. Simplify final expressions where possible.",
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
    blocks: [
      {
        type: "section",
        id: "sec_01",
        title: "Core Concept Review",
        description: "Recall the integration by parts identity before starting the drill.",
        page_break_before: false,
      },
      {
        type: "definition",
        id: "def_01",
        term: "Integration by Parts",
        statement:
          "For continuously differentiable functions $u(x)$ and $v(x)$, $$\\int u\\,dv = uv - \\int v\\,du.$$",
        intuition:
          "This is the integral counterpart to the product rule: shift the derivative onto whichever factor becomes simpler.",
        notation: [
          { symbol: "$u$", meaning: "Factor chosen to differentiate (LIATE heuristic)" },
          { symbol: "$dv$", meaning: "Remaining factor to integrate" },
        ],
      },
      {
        type: "question",
        id: "q_01",
        prompt: "Evaluate the indefinite integral $\\int x e^{2x}\\,dx$.",
        parts: [],
        difficulty: "foundational",
        points: 4,
        workspace: { kind: "lined", height_mm: 36, lines: 5 },
        fillable: true,
      },
      {
        type: "answer",
        id: "ans_01",
        question_id: "q_01",
        final_answer: "$\\frac{1}{2}x e^{2x} - \\frac{1}{4}e^{2x} + C$",
        steps: [
          "Set $u = x \\implies du = dx$ and $dv = e^{2x}\\,dx \\implies v = \\frac{1}{2}e^{2x}$.",
          "Apply $\\int u\\,dv = uv - \\int v\\,du = \\frac{1}{2}x e^{2x} - \\int \\frac{1}{2}e^{2x}\\,dx$.",
          "Evaluate the remaining integral to obtain $\\frac{1}{2}x e^{2x} - \\frac{1}{4}e^{2x} + C$.",
        ],
        notes: "Award 2 pts for choosing $u, dv$ cleanly and 2 pts for the final antiderivative + $C$.",
      },
      {
        type: "question",
        id: "q_02",
        prompt: "Evaluate the definite integral $\\int_1^e \\ln(x)\\,dx$.",
        parts: [],
        difficulty: "standard",
        points: 5,
        workspace: { kind: "blank", height_mm: 40, lines: null },
        fillable: true,
      },
      {
        type: "answer",
        id: "ans_02",
        question_id: "q_02",
        final_answer: "$1$",
        steps: [
          "Let $u = \\ln(x)$, $dv = dx$, so $du = \\frac{1}{x}\\,dx$ and $v = x$.",
          "Compute $[x\\ln(x)]_1^e - \\int_1^e 1\\,dx = (e\\cdot 1 - 0) - (e - 1) = 1$.",
        ],
        notes: null,
      },
    ],
  };
}

let mockStore: WorksheetDocument[] = [createSeedWorksheet()];

function toSummary(doc: WorksheetDocument): WorksheetSummary {
  return {
    id: doc.id,
    title: doc.metadata.title,
    subject: doc.metadata.subject,
    tags: doc.metadata.tags,
    revision: doc.revision,
    block_count: doc.blocks.length,
    updated_at: doc.updated_at,
  };
}

function generateMockTex(
  doc: WorksheetDocument,
  mode: ExportMode,
  interactiveForms: boolean
): string {
  const lines: string[] = [
    "% DailyMasteryWorksheet — Browser Preview Mode (.tex preview)",
    `\\documentclass[${doc.layout.font_size_pt}pt,${doc.layout.paper_size}paper]{article}`,
    `% Mode: ${mode} | Interactive AcroForms: ${interactiveForms}`,
    `\\title{${doc.metadata.title}}`,
    "\\begin{document}",
    "\\maketitle",
    "",
  ];
  for (const b of doc.blocks) {
    lines.push(`% @dmw:block_start id=${b.id} type=${b.type}`);
    if (b.type === "section") {
      lines.push(`\\section*{${b.title}}`);
      if (b.description) lines.push(b.description);
    } else if (b.type === "definition") {
      lines.push(`\\textbf{Definition (${b.term}).} ${b.statement}`);
    } else if (b.type === "explanation") {
      lines.push(`\\textbf{${b.title}:} ${b.body}`);
    } else if (b.type === "question") {
      lines.push(`\\textbf{Question} (${b.points ?? 0} pts): ${b.prompt}`);
    } else if (b.type === "answer" && mode !== "student") {
      lines.push(`\\textbf{Answer:} ${b.final_answer}`);
    } else if (b.type === "diagram") {
      lines.push(b.source);
    }
    lines.push(`% @dmw:block_end id=${b.id}`);
    lines.push("");
  }
  lines.push("\\end{document}");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Public API wrapper
// ---------------------------------------------------------------------------

export async function getAppInfo(): Promise<AppInfo> {
  if (isTauriRuntime()) {
    return tauriInvoke<AppInfo>("get_app_info");
  }
  return {
    version: "0.2.0",
    core_version: "0.2.0",
    latex_version: "0.2.0",
    repository: "kp-97/DailyMasteryWorksheet",
  };
}

export async function getEngineStatus(): Promise<EngineStatus> {
  if (isTauriRuntime()) {
    return tauriInvoke<EngineStatus>("get_engine_status");
  }
  return {
    available: false,
    engine_name: null,
    engine_path: null,
    cache_warm: false,
  };
}

export async function getMcpConfigInfo(): Promise<McpConfigInfo> {
  if (isTauriRuntime()) {
    return tauriInvoke<McpConfigInfo>("get_mcp_config_info");
  }
  const binaryPath = "dmw-mcp";
  const dataDir = "~/.daily-mastery-worksheet";
  const config = {
    mcpServers: {
      "daily-mastery-worksheet": {
        command: binaryPath,
        env: {
          DMW_DATA_DIR: dataDir,
        },
      },
    },
  };
  return {
    binary_path: binaryPath,
    data_dir: dataDir,
    claude_desktop_json: JSON.stringify(config, null, 2),
  };
}

export async function listWorksheets(): Promise<WorksheetSummary[]> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetSummary[]>("list_worksheets");
  }
  return [...mockStore]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(toSummary);
}

export async function getWorksheet(id: string): Promise<WorksheetDocument> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetDocument>("get_worksheet", { id });
  }
  const found = mockStore.find((w) => w.id === id);
  if (!found) throw new Error(`Worksheet '${id}' not found`);
  return structuredClone(found);
}

export async function createWorksheet(
  title?: string,
  subject?: string,
  withStarter = true
): Promise<WorksheetDocument> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetDocument>("create_worksheet", {
      title: title ?? "Untitled Worksheet",
      subject: subject ?? "Mathematics",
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
      title: title ?? "Untitled Worksheet",
      subtitle: null,
      subject: subject ?? "Mathematics",
      tags: [],
      author: null,
      date: ts.slice(0, 10),
      show_student_header: true,
      duration: "20 min",
      instructions: "Show your reasoning clearly.",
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
    blocks: [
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
    ],
  };
  mockStore = [doc, ...mockStore];
  return structuredClone(doc);
}

export async function duplicateWorksheet(id: string): Promise<WorksheetDocument> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorksheetDocument>("duplicate_worksheet", { id });
  }
  const orig = mockStore.find((w) => w.id === id);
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
  mockStore = [copy, ...mockStore];
  return structuredClone(copy);
}

export async function deleteWorksheet(id: string): Promise<void> {
  if (isTauriRuntime()) {
    await tauriInvoke<void>("delete_worksheet", { id });
    return;
  }
  mockStore = mockStore.filter((w) => w.id !== id);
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
  const idx = mockStore.findIndex((w) => w.id === doc.id);
  if (idx >= 0) {
    mockStore[idx] = updated;
  } else {
    mockStore = [updated, ...mockStore];
  }
  return structuredClone(updated);
}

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
