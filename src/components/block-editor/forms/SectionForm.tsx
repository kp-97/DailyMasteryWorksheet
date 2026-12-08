import { MathText } from "../../MathText";
import type { SectionBlock } from "../../../types/worksheet";

export function SectionForm({
  block,
  showPreview,
  onChange,
}: {
  block: SectionBlock;
  showPreview: boolean;
  onChange: (b: SectionBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Section Title
        </span>
        <input
          type="text"
          value={block.title}
          onChange={(e) => onChange({ ...block, title: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Description (optional)
        </span>
        <textarea
          rows={2}
          value={block.description ?? ""}
          onChange={(e) =>
            onChange({ ...block, description: e.target.value || null })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
        <input
          type="checkbox"
          checked={block.page_break_before}
          onChange={(e) =>
            onChange({ ...block, page_break_before: e.target.checked })
          }
          className="rounded border-slate-300"
        />
        <span>Start on a new page</span>
      </label>
      {showPreview && block.description && (
        <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <MathText text={block.description} />
        </div>
      )}
    </div>
  );
}
