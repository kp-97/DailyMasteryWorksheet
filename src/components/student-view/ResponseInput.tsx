import { Grid3X3, Sparkles } from "lucide-react";
import { MathText } from "../MathText";
import { getWorkspaceRows, hasMathSyntax } from "../../lib/studentMode";
import type { Difficulty, WorkspaceConfig } from "../../types/worksheet";

export function difficultyBadgeClasses(difficulty: Difficulty): string {
  switch (difficulty) {
    case "foundational":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "standard":
      return "bg-sky-50 text-sky-700 ring-sky-200";
    case "challenge":
      return "bg-amber-50 text-amber-800 ring-amber-200";
  }
}

export function difficultyLabel(difficulty: Difficulty): string {
  return difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
}

export interface ResponseInputProps {
  id: string;
  workspace: WorkspaceConfig;
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}

export function ResponseInput({
  id,
  workspace,
  value,
  onChange,
  ariaLabel,
}: ResponseInputProps) {
  if (workspace.kind === "none") {
    return null;
  }

  const showPreview = hasMathSyntax(value);
  const rows = getWorkspaceRows(workspace);

  return (
    <div className="mt-3 space-y-2">
      {workspace.kind === "short_answer" ? (
        <input
          id={id}
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
          placeholder="Type your answer (use $...$ for math)..."
          className="w-full rounded-lg border border-slate-300 bg-slate-50/60 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
        />
      ) : workspace.kind === "grid" ? (
        <div className="overflow-hidden rounded-lg border border-slate-300 bg-white focus-within:border-slate-500 focus-within:ring-2 focus-within:ring-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/80 px-3 py-1 text-[11px] font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Grid3X3 className="h-3 w-3 text-slate-400" />
              Grid workspace
            </span>
            <span className="text-[10px] text-slate-400">
              Supports $...$ LaTeX math
            </span>
          </div>
          <textarea
            id={id}
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label={ariaLabel}
            placeholder="Show your working, coordinates, or notes here (use $...$ for math)..."
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(148, 163, 184, 0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.16) 1px, transparent 1px)",
              backgroundSize: "20px 20px",
            }}
            className="block w-full resize-y bg-white px-3.5 py-2.5 text-sm leading-6 text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>
      ) : workspace.kind === "lined" ? (
        <textarea
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
          placeholder="Write your working here (use $...$ for math)..."
          style={{
            backgroundImage:
              "repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(148, 163, 184, 0.25) 27px, rgba(148, 163, 184, 0.25) 28px)",
            backgroundPosition: "0 8px",
          }}
          className="block w-full resize-y rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm leading-7 text-slate-900 placeholder:text-slate-400 transition focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-200"
        />
      ) : (
        <textarea
          id={id}
          rows={rows}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={ariaLabel}
          placeholder="Show your working here (use $...$ for math)..."
          className="block w-full resize-y rounded-lg border border-slate-300 bg-slate-50/50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 transition focus:border-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-200"
        />
      )}

      {showPreview && (
        <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 px-3.5 py-2">
          <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-600">
            <Sparkles className="h-3 w-3" />
            Math Preview
          </div>
          <div className="text-sm text-slate-800">
            <MathText text={value} />
          </div>
        </div>
      )}
    </div>
  );
}
