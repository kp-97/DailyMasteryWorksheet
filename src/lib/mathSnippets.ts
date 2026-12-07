export type MathSnippetCategory =
  | "delimiters"
  | "algebra"
  | "calculus"
  | "structures"
  | "greek";

export interface MathSnippet {
  id: string;
  label: string;
  title: string;
  category: MathSnippetCategory;
  /** Text inserted before the placeholder / wrapped selection. */
  before: string;
  /** Default placeholder selected when no text is currently highlighted. */
  placeholder: string;
  /** Text inserted after the placeholder / wrapped selection. */
  after: string;
  /** Optional raw preview string for tooltips/tests. */
  preview: string;
}

export const MATH_SNIPPETS: readonly MathSnippet[] = [
  {
    id: "inline-math",
    label: "$x$",
    title: "Inline Math ($...$)",
    category: "delimiters",
    before: "$",
    placeholder: "",
    after: "$",
    preview: "$...$",
  },
  {
    id: "display-math",
    label: "\\[…\\]",
    title: "Display Math (\\[...\\])",
    category: "delimiters",
    before: "\\[ ",
    placeholder: "",
    after: " \\]",
    preview: "\\[ ... \\]",
  },
  {
    id: "fraction",
    label: "a/b",
    title: "Fraction (\\frac{a}{b})",
    category: "algebra",
    before: "\\frac{",
    placeholder: "a",
    after: "}{b}",
    preview: "\\frac{a}{b}",
  },
  {
    id: "sqrt",
    label: "√x",
    title: "Square Root (\\sqrt{x})",
    category: "algebra",
    before: "\\sqrt{",
    placeholder: "x",
    after: "}",
    preview: "\\sqrt{x}",
  },
  {
    id: "power",
    label: "xⁿ",
    title: "Power (x^{n})",
    category: "algebra",
    before: "x^{",
    placeholder: "n",
    after: "}",
    preview: "x^{n}",
  },
  {
    id: "subscript",
    label: "xᵢ",
    title: "Subscript (x_{i})",
    category: "algebra",
    before: "x_{",
    placeholder: "i",
    after: "}",
    preview: "x_{i}",
  },
  {
    id: "integral",
    label: "∫",
    title: "Definite Integral (\\int_{a}^{b} f(x)\\,dx)",
    category: "calculus",
    before: "\\int_{",
    placeholder: "a",
    after: "}^{b} f(x)\\,dx",
    preview: "\\int_{a}^{b} f(x)\\,dx",
  },
  {
    id: "sum",
    label: "∑",
    title: "Summation (\\sum_{i=1}^{n})",
    category: "calculus",
    before: "\\sum_{",
    placeholder: "i=1",
    after: "}^{n}",
    preview: "\\sum_{i=1}^{n}",
  },
  {
    id: "limit",
    label: "lim",
    title: "Limit (\\lim_{x \\to 0})",
    category: "calculus",
    before: "\\lim_{",
    placeholder: "x \\to 0",
    after: "}",
    preview: "\\lim_{x \\to 0}",
  },
  {
    id: "derivative",
    label: "d/dx",
    title: "Derivative (\\frac{d}{dx})",
    category: "calculus",
    before: "\\frac{d}{d",
    placeholder: "x",
    after: "}",
    preview: "\\frac{d}{dx}",
  },
  {
    id: "matrix",
    label: "[a b]",
    title: "2×2 Matrix (\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix})",
    category: "structures",
    before: "\\begin{bmatrix} ",
    placeholder: "a",
    after: " & b \\\\ c & d \\end{bmatrix}",
    preview: "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}",
  },
  {
    id: "align",
    label: "align*",
    title: "Aligned Equations (\\begin{align*} ... \\end{align*})",
    category: "structures",
    before: "\\begin{align*}\n  ",
    placeholder: "",
    after: "\n\\end{align*}",
    preview: "\\begin{align*} ... \\end{align*}",
  },
  {
    id: "alpha",
    label: "α",
    title: "Greek alpha (\\alpha)",
    category: "greek",
    before: "\\alpha",
    placeholder: "",
    after: "",
    preview: "\\alpha",
  },
  {
    id: "beta",
    label: "β",
    title: "Greek beta (\\beta)",
    category: "greek",
    before: "\\beta",
    placeholder: "",
    after: "",
    preview: "\\beta",
  },
  {
    id: "theta",
    label: "θ",
    title: "Greek theta (\\theta)",
    category: "greek",
    before: "\\theta",
    placeholder: "",
    after: "",
    preview: "\\theta",
  },
  {
    id: "pi",
    label: "π",
    title: "Greek pi (\\pi)",
    category: "greek",
    before: "\\pi",
    placeholder: "",
    after: "",
    preview: "\\pi",
  },
] as const;

export interface SnippetInsertionResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * Pure helper that inserts a LaTeX math snippet at `selectionStart..selectionEnd`.
 * - If text is selected and the snippet has an `after` part (wrapping snippet),
 *   the selected text replaces the placeholder and the cursor moves to the end of the snippet.
 * - If no text is selected, the snippet's `placeholder` is inserted and highlighted
 *   (or the cursor is placed between `before` and `after` when `placeholder` is empty).
 */
export function applyMathSnippet(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  snippet: MathSnippet
): SnippetInsertionResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));
  const selected = value.slice(start, end);
  const head = value.slice(0, start);
  const tail = value.slice(end);

  const hasSelection = selected.length > 0;
  const isWrapping = snippet.after.length > 0;

  if (hasSelection && isWrapping) {
    const inserted = `${snippet.before}${selected}${snippet.after}`;
    const cursor = start + inserted.length;
    return {
      value: `${head}${inserted}${tail}`,
      selectionStart: cursor,
      selectionEnd: cursor,
    };
  }

  const middle = snippet.placeholder;
  const inserted = `${snippet.before}${middle}${snippet.after}`;
  const nextStart = start + snippet.before.length;
  const nextEnd = nextStart + middle.length;

  return {
    value: `${head}${inserted}${tail}`,
    selectionStart: nextStart,
    selectionEnd: nextEnd,
  };
}

/**
 * Inserts a snippet into a React-controlled `<textarea>` or `<input type="text">`
 * and dispatches a native `input` event so React updates state cleanly.
 */
export function insertSnippetIntoElement(
  el: HTMLTextAreaElement | HTMLInputElement,
  snippet: MathSnippet
): SnippetInsertionResult {
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? start;
  const next = applyMathSnippet(el.value, start, end, snippet);

  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const nativeSetter = Object.getOwnPropertyDescriptor(proto, "value")?.set;

  if (nativeSetter) {
    nativeSetter.call(el, next.value);
  } else {
    el.value = next.value;
  }

  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.focus();
  el.setSelectionRange(next.selectionStart, next.selectionEnd);

  // Preserve cursor position if React reconciles asynchronously on the next frame
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(() => {
      if (document.activeElement === el) {
        el.setSelectionRange(next.selectionStart, next.selectionEnd);
      }
    });
  }

  return next;
}

/**
 * Reorders an array by moving the item at `fromIndex` to insertion slot `toSlot`
 * (where `toSlot` is in `0..items.length`, representing the gap before `toSlot`).
 * Returns `null` if the move is a no-op or out of bounds.
 */
export function reorderByInsertionSlot<T>(
  items: readonly T[],
  fromIndex: number,
  toSlot: number
): T[] | null {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toSlot < 0 ||
    toSlot > items.length
  ) {
    return null;
  }
  if (toSlot === fromIndex || toSlot === fromIndex + 1) {
    return null;
  }

  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  const targetIndex = toSlot > fromIndex ? toSlot - 1 : toSlot;
  next.splice(targetIndex, 0, moved);
  return next;
}
