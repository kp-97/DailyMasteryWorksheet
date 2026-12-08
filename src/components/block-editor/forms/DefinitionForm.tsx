import { MathText } from "../../MathText";
import type { DefinitionBlock } from "../../../types/worksheet";

export function DefinitionForm({
  block,
  showPreview,
  onChange,
}: {
  block: DefinitionBlock;
  showPreview: boolean;
  onChange: (b: DefinitionBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Term</span>
        <input
          type="text"
          value={block.term}
          onChange={(e) => onChange({ ...block, term: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Formal Statement (supports $LaTeX$)
        </span>
        <textarea
          rows={3}
          value={block.statement}
          onChange={(e) => onChange({ ...block, statement: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Intuition (optional)
        </span>
        <textarea
          rows={2}
          value={block.intuition ?? ""}
          onChange={(e) =>
            onChange({ ...block, intuition: e.target.value || null })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>
      {showPreview && (block.statement || block.intuition) && (
        <div className="rounded-md border border-sky-100 bg-sky-50/50 px-3 py-2 text-xs text-slate-800">
          <div className="font-semibold text-sky-900">{block.term}</div>
          <div className="mt-1">
            <MathText text={block.statement} />
          </div>
          {block.intuition && (
            <div className="mt-1.5 border-t border-sky-100 pt-1.5 text-[11px] text-slate-600">
              <MathText text={block.intuition} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
