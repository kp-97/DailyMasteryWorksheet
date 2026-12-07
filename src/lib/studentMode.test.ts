import { describe, expect, it } from "vitest";
import type { Block } from "../types/worksheet";
import {
  buildAnswerMap,
  calculateTotalPoints,
  countQuestions,
  getPartLabel,
  getWorkspaceRows,
  hasMathSyntax,
  resolveWorkspace,
} from "./studentMode";

describe("studentMode helpers", () => {
  it("detects inline and display LaTeX math syntax", () => {
    expect(hasMathSyntax("x = 5")).toBe(false);
    expect(hasMathSyntax("Price is $5")).toBe(false);
    expect(hasMathSyntax("Solve $x^2 + 1 = 0$")).toBe(true);
    expect(hasMathSyntax("$$\\int_0^1 x\\,dx$$")).toBe(true);
    expect(hasMathSyntax("Use \\(\\frac{1}{2}\\) here")).toBe(true);
    expect(hasMathSyntax("\\[a^2 + b^2 = c^2\\]")).toBe(true);
  });

  it("maps linked answer blocks by question_id and ignores unlinked answers", () => {
    const blocks: Block[] = [
      {
        type: "question",
        id: "q1",
        prompt: "Compute $2+2$.",
        parts: [],
        points: 2,
        fillable: true,
      },
      {
        type: "answer",
        id: "a1",
        question_id: "q1",
        final_answer: "$4$",
        steps: ["Add 2 and 2."],
      },
      {
        type: "answer",
        id: "a2",
        question_id: null,
        final_answer: "Standalone",
        steps: [],
      },
    ];

    const map = buildAnswerMap(blocks);
    expect(map.size).toBe(1);
    expect(map.get("q1")?.final_answer).toBe("$4$");
    expect(calculateTotalPoints(blocks)).toBe(2);
    expect(countQuestions(blocks)).toBe(1);
  });

  it("computes part labels and workspace rows safely", () => {
    expect(getPartLabel(null, 0)).toBe("a");
    expect(getPartLabel("  ", 2)).toBe("c");
    expect(getPartLabel("ii", 1)).toBe("ii");

    expect(resolveWorkspace(undefined, undefined)).toEqual({
      kind: "blank",
      lines: 4,
    });
    expect(getWorkspaceRows({ kind: "lined", lines: 6 })).toBe(6);
    expect(getWorkspaceRows({ kind: "blank", height_mm: 40 })).toBe(5);
    expect(getWorkspaceRows({ kind: "grid" })).toBe(5);
  });
});
