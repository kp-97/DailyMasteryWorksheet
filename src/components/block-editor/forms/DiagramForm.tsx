import type {
  Alignment,
  DiagramBlock,
  DiagramKind,
} from "../../../types/worksheet";

export function DiagramForm({
  block,
  onChange,
}: {
  block: DiagramBlock;
  onChange: (b: DiagramBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-2.5">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Kind</span>
          <select
            value={block.kind}
            onChange={(e) =>
              onChange({ ...block, kind: e.target.value as DiagramKind })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="tikz">TikZ</option>
            <option value="svg">SVG</option>
            <option value="image">Image Path</option>
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Width (0.2–1.0)
          </span>
          <input
            type="number"
            min={0.2}
            max={1}
            step={0.05}
            value={block.width_fraction}
            onChange={(e) =>
              onChange({
                ...block,
                width_fraction: Math.min(
                  1,
                  Math.max(0.2, Number.parseFloat(e.target.value) || 0.75)
                ),
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Alignment
          </span>
          <select
            value={block.alignment}
            onChange={(e) =>
              onChange({ ...block, alignment: e.target.value as Alignment })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="center">Center</option>
            <option value="left">Left</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          {block.kind === "tikz" ? "TikZ Source" : "Source / Path"}
        </span>
        <textarea
          rows={5}
          value={block.source}
          onChange={(e) => onChange({ ...block, source: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 focus:border-slate-400 focus:bg-white focus:outline-none"
        />
      </label>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Caption (optional)
        </span>
        <input
          type="text"
          value={block.caption ?? ""}
          onChange={(e) =>
            onChange({ ...block, caption: e.target.value || null })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
        />
      </label>
    </div>
  );
}
