import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { MathText } from "../../MathText";
import {
  addQuestionPart,
  DEFAULT_LINED_WORKSPACE_LINES,
  DEFAULT_PART_WORKSPACE_HEIGHT_MM,
  moveQuestionPart,
  normalizeWorkspaceForKind,
  partLabelForIndex,
  removeQuestionPart,
  updateQuestionPart,
} from "../../../lib/questionParts";
import type { QuestionPart, WorkspaceKind } from "../../../types/worksheet";

interface QuestionPartsEditorProps {
  parts: QuestionPart[];
  showPreview: boolean;
  onChange: (parts: QuestionPart[]) => void;
}

export function QuestionPartsEditor({
  parts,
  showPreview,
  onChange,
}: QuestionPartsEditorProps) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-semibold text-slate-700">
            Sub-questions (a), (b), (c)
          </span>
          <p className="text-[10px] text-slate-500">
            Optional multi-part prompts with individual student workspaces.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(addQuestionPart(parts))}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
        >
          <Plus className="h-3 w-3" />
          Add Part
        </button>
      </div>

      {parts.length > 0 && (
        <div className="space-y-2">
          {parts.map((part, idx) => {
            const label = partLabelForIndex(idx);
            const wsKind: WorkspaceKind = part.workspace?.kind ?? "none";
            const wsHeight =
              part.workspace?.height_mm ?? DEFAULT_PART_WORKSPACE_HEIGHT_MM;
            const wsLines =
              part.workspace?.lines ?? DEFAULT_LINED_WORKSPACE_LINES;

            return (
              <div
                key={idx}
                className="space-y-2 rounded-md border border-slate-200 bg-white p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    ({label})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onChange(moveQuestionPart(parts, idx, idx - 1))}
                      title={`Move part (${label}) up`}
                      aria-label={`Move part (${label}) up`}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === parts.length - 1}
                      onClick={() => onChange(moveQuestionPart(parts, idx, idx + 1))}
                      title={`Move part (${label}) down`}
                      aria-label={`Move part (${label}) down`}
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:opacity-35"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(removeQuestionPart(parts, idx))}
                      title={`Delete part (${label})`}
                      aria-label={`Delete part (${label})`}
                      className="rounded p-1 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <textarea
                  rows={2}
                  placeholder={`Sub-question (${label}) prompt (supports $LaTeX$)...`}
                  value={part.prompt}
                  onChange={(e) =>
                    onChange(
                      updateQuestionPart(parts, idx, { prompt: e.target.value })
                    )
                  }
                  className="w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                />

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <label className="block">
                    <span className="text-[10px] font-medium text-slate-500">
                      Workspace
                    </span>
                    <select
                      value={wsKind}
                      onChange={(e) =>
                        onChange(
                          updateQuestionPart(parts, idx, {
                            workspace: normalizeWorkspaceForKind(
                              e.target.value as WorkspaceKind,
                              part.workspace
                            ),
                          })
                        )
                      }
                      className="mt-0.5 w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    >
                      <option value="blank">Blank Box</option>
                      <option value="lined">Lined</option>
                      <option value="grid">Grid</option>
                      <option value="short_answer">Short Answer</option>
                      <option value="none">None</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="text-[10px] font-medium text-slate-500">
                      Height (mm)
                    </span>
                    <input
                      type="number"
                      min={8}
                      max={180}
                      disabled={wsKind === "none"}
                      value={wsKind === "none" ? "" : wsHeight}
                      onChange={(e) =>
                        onChange(
                          updateQuestionPart(parts, idx, {
                            workspace: {
                              kind: wsKind,
                              height_mm:
                                Number.parseInt(e.target.value, 10) ||
                                DEFAULT_PART_WORKSPACE_HEIGHT_MM,
                              lines: part.workspace?.lines ?? null,
                            },
                          })
                        )
                      }
                      className="mt-0.5 w-full rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </label>

                  {wsKind === "lined" && (
                    <label className="block">
                      <span className="text-[10px] font-medium text-slate-500">
                        Lines
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={wsLines}
                        onChange={(e) =>
                          onChange(
                            updateQuestionPart(parts, idx, {
                              workspace: {
                                kind: "lined",
                                height_mm: wsHeight,
                                lines:
                                  Number.parseInt(e.target.value, 10) ||
                                  DEFAULT_LINED_WORKSPACE_LINES,
                              },
                            })
                          )
                        }
                        className="mt-0.5 w-full rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-800"
                      />
                    </label>
                  )}
                </div>

                {showPreview && part.prompt && (
                  <div className="rounded bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800">
                    <span className="mr-1.5 font-semibold">({label})</span>
                    <MathText text={part.prompt} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
