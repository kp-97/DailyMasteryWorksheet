import type {
  AnswerBlock,
  Block,
  QuestionBlock,
  WorkspaceConfig,
} from "../types/worksheet";

/**
 * Returns true if the text contains inline or display LaTeX math delimiters
 * (`$...$`, `$$...$$`, `\(...\)`, or `\[...\]`).
 */
export function hasMathSyntax(text: string): boolean {
  if (!text) return false;
  return /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+?(?<!\\)\$)/.test(
    text
  );
}

/**
 * Builds a lookup map from `question_id` to its linked `AnswerBlock`.
 */
export function buildAnswerMap(blocks: Block[]): Map<string, AnswerBlock> {
  const map = new Map<string, AnswerBlock>();
  for (const block of blocks) {
    if (block.type === "answer" && block.question_id) {
      map.set(block.question_id, block);
    }
  }
  return map;
}

/**
 * Computes total points across all question blocks that specify `points`.
 */
export function calculateTotalPoints(blocks: Block[]): number {
  let total = 0;
  for (const block of blocks) {
    if (block.type === "question" && typeof block.points === "number") {
      total += block.points;
    }
  }
  return total;
}

/**
 * Returns the display label for a question sub-part (e.g. "a", "b", "c").
 */
export function getPartLabel(label: string | null | undefined, index: number): string {
  const trimmed = label?.trim();
  if (trimmed) return trimmed;
  return String.fromCharCode(97 + (index % 26));
}

/**
 * Resolves the effective workspace configuration for a question or sub-part.
 */
export function resolveWorkspace(
  partWorkspace?: WorkspaceConfig | null,
  questionWorkspace?: WorkspaceConfig | null
): WorkspaceConfig {
  if (partWorkspace) return partWorkspace;
  if (questionWorkspace) return questionWorkspace;
  return { kind: "blank", lines: 4 };
}

/**
 * Computes a sensible textarea row count from workspace config.
 */
export function getWorkspaceRows(workspace: WorkspaceConfig): number {
  if (workspace.lines && workspace.lines > 0) {
    return Math.min(Math.max(workspace.lines, 2), 14);
  }
  if (workspace.height_mm && workspace.height_mm > 0) {
    return Math.min(Math.max(Math.round(workspace.height_mm / 8), 2), 14);
  }
  return workspace.kind === "grid" ? 5 : 4;
}

/**
 * Counts how many questions exist in a list of blocks.
 */
export function countQuestions(blocks: Block[]): number {
  return blocks.filter((b): b is QuestionBlock => b.type === "question").length;
}
