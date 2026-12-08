import type { LayoutConfig } from "../../types/worksheet";

interface AnswerLayoutOptionsProps {
  layout: LayoutConfig;
  onChange: (patch: Partial<LayoutConfig>) => void;
}

export function AnswerLayoutOptions({
  layout,
  onChange,
}: AnswerLayoutOptionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs text-slate-700">
      <span className="text-[11px] font-medium text-slate-600">
        Answer Parts on New Line:
      </span>
      <label className="inline-flex cursor-pointer items-center gap-1.5">
        <input
          type="checkbox"
          checked={Boolean(layout.answer_parts_new_line_educator)}
          onChange={(e) =>
            onChange({ answer_parts_new_line_educator: e.target.checked })
          }
          className="rounded border-slate-300 text-slate-900"
        />
        <span>Educator PDF</span>
      </label>
      <label className="inline-flex cursor-pointer items-center gap-1.5">
        <input
          type="checkbox"
          checked={Boolean(layout.answer_parts_new_line_answers)}
          onChange={(e) =>
            onChange({ answer_parts_new_line_answers: e.target.checked })
          }
          className="rounded border-slate-300 text-slate-900"
        />
        <span>Answers PDF</span>
      </label>
    </div>
  );
}
