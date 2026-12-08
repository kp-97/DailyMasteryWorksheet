import type {
  ExportMode,
  Folder,
  WorksheetDocument,
  WorksheetSummary,
} from "../../types/worksheet";

// ---------------------------------------------------------------------------
// In-memory mock fallback for browser preview outside Tauri
// ---------------------------------------------------------------------------

export const nowIso = () => new Date().toISOString();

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
      page_number_alignment: "right",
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

export const mockState: {
  worksheets: WorksheetDocument[];
  folders: Folder[];
  worksheetFolders: Map<string, string>;
} = {
  worksheets: [createSeedWorksheet()],
  folders: [],
  worksheetFolders: new Map<string, string>(),
};

export function toSummary(doc: WorksheetDocument): WorksheetSummary {
  return {
    id: doc.id,
    title: doc.metadata.title,
    subject: doc.metadata.subject,
    tags: doc.metadata.tags,
    revision: doc.revision,
    block_count: doc.blocks.length,
    updated_at: doc.updated_at,
    folder_id: mockState.worksheetFolders.get(doc.id) ?? null,
  };
}

export function generateMockTex(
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
    if (mode === "answer_key_appendix" && b.type !== "answer") {
      continue;
    }
    if (mode === "student" && b.type === "answer") {
      continue;
    }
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
    } else if (b.type === "answer") {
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
