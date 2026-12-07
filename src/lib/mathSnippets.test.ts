import { describe, expect, it } from "vitest";
import {
  MATH_SNIPPETS,
  applyMathSnippet,
  reorderByInsertionSlot,
  type MathSnippet,
} from "./mathSnippets";

function getSnippet(id: string): MathSnippet {
  const found = MATH_SNIPPETS.find((s) => s.id === id);
  if (!found) {
    throw new Error(`Missing expected snippet: ${id}`);
  }
  return found;
}

describe("MATH_SNIPPETS catalog", () => {
  it("contains all curated STEM LaTeX snippets with unique ids", () => {
    const ids = MATH_SNIPPETS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const requiredId of [
      "inline-math",
      "display-math",
      "fraction",
      "sqrt",
      "power",
      "subscript",
      "integral",
      "sum",
      "limit",
      "derivative",
      "matrix",
      "align",
      "alpha",
      "beta",
      "theta",
      "pi",
    ]) {
      expect(ids).toContain(requiredId);
    }
  });
});

describe("applyMathSnippet", () => {
  it("inserts inline math at cursor and places cursor inside delimiters", () => {
    const result = applyMathSnippet("Solve ", 6, 6, getSnippet("inline-math"));
    expect(result).toEqual({
      value: "Solve $$",
      selectionStart: 7,
      selectionEnd: 7,
    });
  });

  it("wraps selected text with inline math and moves cursor after closing delimiter", () => {
    const result = applyMathSnippet(
      "Compute x^2 + 1 today",
      8,
      15,
      getSnippet("inline-math")
    );
    expect(result).toEqual({
      value: "Compute $x^2 + 1$ today",
      selectionStart: 17,
      selectionEnd: 17,
    });
  });

  it("inserts fraction and selects the numerator placeholder", () => {
    const result = applyMathSnippet("y = ", 4, 4, getSnippet("fraction"));
    expect(result.value).toBe("y = \\frac{a}{b}");
    expect(result.value.slice(result.selectionStart, result.selectionEnd)).toBe("a");
  });

  it("wraps selected text into square root", () => {
    const result = applyMathSnippet("Find x+1", 5, 8, getSnippet("sqrt"));
    expect(result).toEqual({
      value: "Find \\sqrt{x+1}",
      selectionStart: 15,
      selectionEnd: 15,
    });
  });

  it("inserts integral, sum, limit, derivative, matrix, and align snippets cleanly", () => {
    expect(applyMathSnippet("", 0, 0, getSnippet("integral")).value).toBe(
      "\\int_{a}^{b} f(x)\\,dx"
    );
    expect(applyMathSnippet("", 0, 0, getSnippet("sum")).value).toBe(
      "\\sum_{i=1}^{n}"
    );
    expect(applyMathSnippet("", 0, 0, getSnippet("limit")).value).toBe(
      "\\lim_{x \\to 0}"
    );
    expect(applyMathSnippet("", 0, 0, getSnippet("derivative")).value).toBe(
      "\\frac{d}{dx}"
    );
    expect(applyMathSnippet("", 0, 0, getSnippet("matrix")).value).toBe(
      "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}"
    );

    const align = applyMathSnippet("", 0, 0, getSnippet("align"));
    expect(align.value).toBe("\\begin{align*}\n  \n\\end{align*}");
    expect(align.selectionStart).toBe("\\begin{align*}\n  ".length);
    expect(align.selectionEnd).toBe(align.selectionStart);
  });

  it("inserts Greek symbols and replaces any selection", () => {
    const result = applyMathSnippet("Angle x rad", 6, 7, getSnippet("theta"));
    expect(result).toEqual({
      value: "Angle \\theta rad",
      selectionStart: 12,
      selectionEnd: 12,
    });
  });

  it("clamps out-of-range selection offsets safely", () => {
    const result = applyMathSnippet("abc", -5, 99, getSnippet("pi"));
    expect(result).toEqual({
      value: "\\pi",
      selectionStart: 3,
      selectionEnd: 3,
    });
  });
});

describe("reorderByInsertionSlot", () => {
  const items = ["A", "B", "C", "D"];

  it("moves an item forward to a later slot", () => {
    expect(reorderByInsertionSlot(items, 0, 3)).toEqual(["B", "C", "A", "D"]);
    expect(reorderByInsertionSlot(items, 1, 4)).toEqual(["A", "C", "D", "B"]);
  });

  it("moves an item backward to an earlier slot", () => {
    expect(reorderByInsertionSlot(items, 3, 1)).toEqual(["A", "D", "B", "C"]);
    expect(reorderByInsertionSlot(items, 2, 0)).toEqual(["C", "A", "B", "D"]);
  });

  it("returns null for no-op slots or out-of-bounds indices", () => {
    expect(reorderByInsertionSlot(items, 1, 1)).toBeNull();
    expect(reorderByInsertionSlot(items, 1, 2)).toBeNull();
    expect(reorderByInsertionSlot(items, -1, 2)).toBeNull();
    expect(reorderByInsertionSlot(items, 1, 5)).toBeNull();
  });
});
