import {
  BookOpen,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Lightbulb,
  Type,
} from "lucide-react";
import type { Block, BlockType, QuestionBlock } from "../../types/worksheet";

export function nextBlockId(blocks: Block[], prefix: string): string {
  const existing = new Set(blocks.map((b) => b.id));
  for (let i = 1; i < 1000; i += 1) {
    const candidate = `${prefix}_${String(i).padStart(2, "0")}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${prefix}_${Date.now().toString(36)}`;
}

export function createBlock(type: BlockType, existingBlocks: Block[]): Block {
  switch (type) {
    case "section":
      return {
        type: "section",
        id: nextBlockId(existingBlocks, "sec"),
        title: "New Section",
        description: null,
        page_break_before: false,
      };
    case "definition":
      return {
        type: "definition",
        id: nextBlockId(existingBlocks, "def"),
        term: "Key Term",
        statement: "State the formal definition using $math$ as needed.",
        intuition: null,
        notation: [],
        page_break_before: false,
      };
    case "explanation":
      return {
        type: "explanation",
        id: nextBlockId(existingBlocks, "exp"),
        title: "Worked Example",
        body: "Walk through the reasoning step by step.",
        steps: [],
        callout: null,
        page_break_before: false,
      };
    case "question":
      return {
        type: "question",
        id: nextBlockId(existingBlocks, "q"),
        prompt: "Evaluate or solve the problem.",
        parts: [],
        difficulty: "standard",
        points: 4,
        workspace: { kind: "lined", height_mm: 35, lines: null },
        fillable: true,
        page_break_before: false,
      };
    case "answer": {
      const lastQuestion = [...existingBlocks]
        .reverse()
        .find((b): b is QuestionBlock => b.type === "question");
      return {
        type: "answer",
        id: nextBlockId(existingBlocks, "ans"),
        question_id: lastQuestion?.id ?? null,
        final_answer: "",
        steps: [],
        notes: null,
        page_break_before: false,
      };
    }
    case "diagram":
      return {
        type: "diagram",
        id: nextBlockId(existingBlocks, "diag"),
        kind: "tikz",
        source:
          "\\begin{tikzpicture}\n  \\draw[->] (-0.5,0) -- (4,0) node[right] {$x$};\n  \\draw[->] (0,-0.5) -- (0,2.5) node[above] {$y$};\n  \\draw[thick, domain=0:3.5, smooth] plot (\\x, {0.2*\\x*\\x});\n\\end{tikzpicture}",
        caption: null,
        alt_text: null,
        width_fraction: 0.75,
        alignment: "center",
        page_break_before: false,
      };
  }
}

export const BLOCK_META: Record<
  BlockType,
  { label: string; badgeClass: string; icon: typeof Type }
> = {
  section: {
    label: "Section",
    badgeClass: "bg-slate-100 text-slate-700 ring-slate-200",
    icon: Type,
  },
  definition: {
    label: "Definition",
    badgeClass: "bg-sky-50 text-sky-700 ring-sky-200",
    icon: BookOpen,
  },
  explanation: {
    label: "Explanation",
    badgeClass: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    icon: Lightbulb,
  },
  question: {
    label: "Question",
    badgeClass: "bg-amber-50 text-amber-800 ring-amber-200",
    icon: HelpCircle,
  },
  answer: {
    label: "Answer",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    icon: KeyRound,
  },
  diagram: {
    label: "Diagram",
    badgeClass: "bg-violet-50 text-violet-700 ring-violet-200",
    icon: ImageIcon,
  },
};

export function blockSummaryLine(block: Block): string {
  switch (block.type) {
    case "section":
      return block.title || "Untitled section";
    case "definition":
      return block.term || "Untitled definition";
    case "explanation":
      return block.title || "Untitled explanation";
    case "question":
      return block.prompt.slice(0, 90) || "Empty question";
    case "answer":
      return `${block.question_id ? `For ${block.question_id}: ` : ""}${
        block.final_answer.slice(0, 70) || "Empty answer"
      }`;
    case "diagram":
      return block.caption || `${block.kind.toUpperCase()} diagram`;
  }
}
