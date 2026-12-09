import type {
  QuestionPart,
  WorkspaceConfig,
  WorkspaceKind,
} from "../types/worksheet";

export const DEFAULT_PART_WORKSPACE_HEIGHT_MM = 24;
export const DEFAULT_LINED_WORKSPACE_LINES = 3;

export function partLabelForIndex(index: number): string {
  if (index < 0) return "a";
  let n = index;
  let label = "";
  do {
    label = String.fromCharCode(97 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

export function createDefaultQuestionPart(): QuestionPart {
  return {
    label: null,
    prompt: "",
    workspace: {
      kind: "blank",
      height_mm: DEFAULT_PART_WORKSPACE_HEIGHT_MM,
      lines: null,
    },
  };
}

export function normalizeWorkspaceForKind(
  kind: WorkspaceKind,
  prev?: WorkspaceConfig | null,
  defaultHeightMm = DEFAULT_PART_WORKSPACE_HEIGHT_MM
): WorkspaceConfig {
  const height_mm =
    kind === "none" ? null : prev?.height_mm ?? defaultHeightMm;
  const lines =
    kind === "lined"
      ? prev?.lines ?? DEFAULT_LINED_WORKSPACE_LINES
      : null;
  return { kind, height_mm, lines };
}

export function addQuestionPart(parts: QuestionPart[]): QuestionPart[] {
  return [...parts, createDefaultQuestionPart()];
}

export function updateQuestionPart(
  parts: QuestionPart[],
  index: number,
  patch: Partial<QuestionPart>
): QuestionPart[] {
  if (index < 0 || index >= parts.length) return parts;
  return parts.map((part, i) => (i === index ? { ...part, ...patch } : part));
}

export function removeQuestionPart(
  parts: QuestionPart[],
  index: number
): QuestionPart[] {
  if (index < 0 || index >= parts.length) return parts;
  return parts.filter((_, i) => i !== index);
}

export function moveQuestionPart(
  parts: QuestionPart[],
  fromIndex: number,
  toIndex: number
): QuestionPart[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= parts.length ||
    toIndex >= parts.length
  ) {
    return parts;
  }
  const next = [...parts];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}
