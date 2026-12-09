import { describe, expect, it } from "vitest";
import {
  addQuestionPart,
  DEFAULT_LINED_WORKSPACE_LINES,
  DEFAULT_PART_WORKSPACE_HEIGHT_MM,
  moveQuestionPart,
  normalizeWorkspaceForKind,
  partLabelForIndex,
  removeQuestionPart,
  updateQuestionPart,
} from "./questionParts";

describe("questionParts", () => {
  it("generates alphabetic sub-question labels (a), (b), ..., (aa)", () => {
    expect(partLabelForIndex(0)).toBe("a");
    expect(partLabelForIndex(1)).toBe("b");
    expect(partLabelForIndex(25)).toBe("z");
    expect(partLabelForIndex(26)).toBe("aa");
  });

  it("adds, updates, reorders, and deletes parts immutably", () => {
    let parts = addQuestionPart([]);
    parts = addQuestionPart(parts);
    parts = addQuestionPart(parts);
    expect(parts).toHaveLength(3);

    parts = updateQuestionPart(parts, 0, { prompt: "Find $f'(x)$." });
    parts = updateQuestionPart(parts, 1, { prompt: "Find $f''(x)$." });
    parts = updateQuestionPart(parts, 2, { prompt: "Sketch $f(x)$." });

    const reordered = moveQuestionPart(parts, 2, 0);
    expect(reordered.map((p) => p.prompt)).toEqual([
      "Sketch $f(x)$.",
      "Find $f'(x)$.",
      "Find $f''(x)$.",
    ]);
    // Original untouched
    expect(parts[0].prompt).toBe("Find $f'(x)$.");

    const removed = removeQuestionPart(reordered, 1);
    expect(removed.map((p) => p.prompt)).toEqual([
      "Sketch $f(x)$.",
      "Find $f''(x)$.",
    ]);
  });

  it("normalizes workspace configs when switching workspace kind", () => {
    const lined = normalizeWorkspaceForKind("lined", null);
    expect(lined).toEqual({
      kind: "lined",
      height_mm: DEFAULT_PART_WORKSPACE_HEIGHT_MM,
      lines: DEFAULT_LINED_WORKSPACE_LINES,
    });

    const blank = normalizeWorkspaceForKind("blank", {
      kind: "lined",
      height_mm: 40,
      lines: 5,
    });
    expect(blank).toEqual({
      kind: "blank",
      height_mm: 40,
      lines: null,
    });

    const none = normalizeWorkspaceForKind("none", blank);
    expect(none).toEqual({
      kind: "none",
      height_mm: null,
      lines: null,
    });
  });
});
