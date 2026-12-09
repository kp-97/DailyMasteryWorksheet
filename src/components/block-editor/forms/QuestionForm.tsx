import { MathText } from "../../MathText";
import { QuestionPartsEditor } from "./QuestionPartsEditor";
import type {
  Difficulty,
  QuestionBlock,
  WorkspaceKind,
} from "../../../types/worksheet";

export function QuestionForm({
  block,
  showPreview,
  onChange,
}: {
  block: QuestionBlock;
  showPreview: boolean;
  onChange: (b: QuestionBlock) => void;
}) {
  const wsKind: WorkspaceKind = block.workspace?.kind ?? "blank";
  const wsHeight = block.workspace?.height_mm ?? 35;
  const hasParts = block.parts.length > 0;

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Question Prompt (supports $LaTeX$)
        </span>
        <textarea
          rows={3}
          value={block.prompt}
          onChange={(e) => onChange({ ...block, prompt: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Points</span>
          <input
            type="number"
            min={0}
            max={100}
            value={block.points ?? ""}
            onChange={(e) =>
              onChange({
                ...block,
                points:
                  e.target.value === "" ? null : Number.parseInt(e.target.value, 10),
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Difficulty
          </span>
          <select
            value={block.difficulty ?? ""}
            onChange={(e) =>
              onChange({
                ...block,
                difficulty: (e.target.value || null) as Difficulty | null,
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
          >
            <option value="">Unspecified</option>
            <option value="foundational">Foundational</option>
            <option value="standard">Standard</option>
            <option value="challenge">Challenge</option>
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Workspace{hasParts ? " (per-part active)" : ""}
          </span>
          <select
            value={wsKind}
            disabled={hasParts}
            onChange={(e) =>
              onChange({
                ...block,
                workspace: {
                  kind: e.target.value as WorkspaceKind,
                  height_mm: wsHeight,
                  lines: block.workspace?.lines ?? null,
                },
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
          >
            <option value="blank">Blank Box</option>
            <option value="lined">Lined</option>
            <option value="grid">Grid</option>
            <option value="short_answer">Short Answer</option>
            <option value="none">None</option>
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Height (mm)
          </span>
          <input
            type="number"
            min={8}
            max={180}
            disabled={hasParts || wsKind === "none"}
            value={wsHeight}
            onChange={(e) =>
              onChange({
                ...block,
                workspace: {
                  kind: wsKind,
                  height_mm: Number.parseInt(e.target.value, 10) || 35,
                  lines: block.workspace?.lines ?? null,
                },
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
          />
        </label>
      </div>

      <QuestionPartsEditor
        parts={block.parts}
        showPreview={showPreview}
        onChange={(parts) => onChange({ ...block, parts })}
      />

      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
        <input
          type="checkbox"
          checked={block.fillable}
          onChange={(e) => onChange({ ...block, fillable: e.target.checked })}
          className="rounded border-slate-300"
        />
        <span>Fillable PDF answer field (AcroForm)</span>
      </label>

      {showPreview && block.prompt && (
        <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-800">
          <MathText text={block.prompt} />
        </div>
      )}
    </div>
  );
}
