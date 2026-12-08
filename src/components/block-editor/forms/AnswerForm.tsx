import { MathText } from "../../MathText";
import type { AnswerBlock } from "../../../types/worksheet";

export function AnswerForm({
  block,
  questionIds,
  showPreview,
  onChange,
}: {
  block: AnswerBlock;
  questionIds: string[];
  showPreview: boolean;
  onChange: (b: AnswerBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Linked Question ID
          </span>
          <select
            value={block.question_id ?? ""}
            onChange={(e) =>
              onChange({ ...block, question_id: e.target.value || null })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="">Unlinked</option>
            {questionIds.map((qid) => (
              <option key={qid} value={qid}>
                {qid}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="text-[11px] font-medium text-slate-600">
            Final Answer
          </span>
          <input
            type="text"
            value={block.final_answer}
            onChange={(e) =>
              onChange({ ...block, final_answer: e.target.value })
            }
            placeholder="e.g. $x = 6$"
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
          />
        </label>
      </div>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Solution Steps (one per line)
        </span>
        <textarea
          rows={3}
          value={block.steps.join("\n")}
          onChange={(e) =>
            onChange({
              ...block,
              steps: e.target.value
                .split("\n")
                .map((s) => s.trim())
                .filter((s) => s.length > 0),
            })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Grading Notes (optional)
        </span>
        <input
          type="text"
          value={block.notes ?? ""}
          onChange={(e) => onChange({ ...block, notes: e.target.value || null })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
        />
      </label>

      {showPreview && (block.final_answer || block.steps.length > 0) && (
        <div className="rounded-md border border-emerald-100 bg-emerald-50/50 px-3 py-2 text-xs text-slate-800">
          <div className="font-semibold text-emerald-900">
            Answer: <MathText text={block.final_answer} />
          </div>
          {block.steps.length > 0 && (
            <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[11px] text-slate-700">
              {block.steps.map((s, i) => (
                <li key={i}>
                  <MathText text={s} />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
