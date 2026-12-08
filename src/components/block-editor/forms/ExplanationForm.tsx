import { MathText } from "../../MathText";
import type { CalloutKind, ExplanationBlock } from "../../../types/worksheet";

export function ExplanationForm({
  block,
  showPreview,
  onChange,
}: {
  block: ExplanationBlock;
  showPreview: boolean;
  onChange: (b: ExplanationBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Title</span>
        <input
          type="text"
          value={block.title}
          onChange={(e) => onChange({ ...block, title: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Body</span>
        <textarea
          rows={3}
          value={block.body}
          onChange={(e) => onChange({ ...block, body: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Steps (one per line)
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
          placeholder="Step 1...&#10;Step 2..."
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Callout
          </span>
          <select
            value={block.callout?.kind ?? "none"}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "none") {
                onChange({ ...block, callout: null });
              } else {
                onChange({
                  ...block,
                  callout: {
                    kind: val as CalloutKind,
                    text: block.callout?.text ?? "",
                  },
                });
              }
            }}
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="none">None</option>
            <option value="tip">Tip</option>
            <option value="pitfall">Common Pitfall</option>
          </select>
        </label>
        {block.callout && (
          <label className="block sm:col-span-2">
            <span className="text-[11px] font-medium text-slate-600">
              Callout Text
            </span>
            <input
              type="text"
              value={block.callout.text}
              onChange={(e) =>
                onChange({
                  ...block,
                  callout: { ...block.callout!, text: e.target.value },
                })
              }
              className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
            />
          </label>
        )}
      </div>

      {showPreview && (block.body || block.steps.length > 0) && (
        <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-800">
          <MathText text={block.body} />
          {block.steps.length > 0 && (
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-700">
              {block.steps.map((step, i) => (
                <li key={i}>
                  <MathText text={step} />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
