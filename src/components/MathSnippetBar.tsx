import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Sigma } from "lucide-react";
import {
  MATH_SNIPPETS,
  type MathSnippet,
  type MathSnippetCategory,
} from "../lib/mathSnippets";

interface MathSnippetBarProps {
  onInsert: (snippet: MathSnippet) => boolean;
}

const CATEGORY_ORDER: readonly MathSnippetCategory[] = [
  "delimiters",
  "algebra",
  "calculus",
  "structures",
  "greek",
];

export function MathSnippetBar({ onInsert }: MathSnippetBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);
  const hintTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  const handleClick = (snippet: MathSnippet) => {
    const inserted = onInsert(snippet);
    if (!inserted) {
      setHintVisible(true);
      if (hintTimerRef.current !== null) {
        window.clearTimeout(hintTimerRef.current);
      }
      hintTimerRef.current = window.setTimeout(() => {
        setHintVisible(false);
        hintTimerRef.current = null;
      }, 2200);
    } else if (hintVisible) {
      setHintVisible(false);
    }
  };

  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    items: MATH_SNIPPETS.filter((s) => s.category === category),
  })).filter((g) => g.items.length > 0);

  return (
    <div
      className="sticky top-0 z-20 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 shadow-xs backdrop-blur-xs"
      role="toolbar"
      aria-label="LaTeX math snippets"
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setCollapsed((v) => !v)}
          title={collapsed ? "Expand math snippet palette" : "Collapse math snippet palette"}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
        >
          {collapsed ? (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          )}
          <Sigma className="h-3.5 w-3.5 text-indigo-600" />
          <span>Math</span>
        </button>

        {!collapsed ? (
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
            {groups.map((group, groupIndex) => (
              <Fragment key={group.category}>
                {groupIndex > 0 && (
                  <span
                    aria-hidden="true"
                    className="mx-0.5 h-4 w-px shrink-0 bg-slate-200"
                  />
                )}
                {group.items.map((snippet) => (
                  <button
                    key={snippet.id}
                    type="button"
                    title={snippet.title}
                    aria-label={snippet.title}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleClick(snippet)}
                    className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 active:bg-indigo-100"
                  >
                    {snippet.label}
                  </button>
                ))}
              </Fragment>
            ))}
          </div>
        ) : (
          <span className="truncate text-[11px] text-slate-400">
            Quick-insert LaTeX snippets (collapsed)
          </span>
        )}

        {hintVisible && (
          <span className="shrink-0 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-amber-200">
            Focus a text field first
          </span>
        )}
      </div>
    </div>
  );
}
