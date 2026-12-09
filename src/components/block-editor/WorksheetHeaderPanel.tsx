import { useState } from "react";
import { ChevronDown, ChevronRight, Settings2 } from "lucide-react";
import type { PaperSize, WorksheetDocument } from "../../types/worksheet";
import { AnswerLayoutOptions } from "./AnswerLayoutOptions";
import { HeaderFooterOverrides } from "./HeaderFooterOverrides";
import { LayoutPresetSelector } from "./LayoutPresetSelector";
import { StudentHeaderFieldsEditor } from "./StudentHeaderFieldsEditor";

interface WorksheetHeaderPanelProps {
  activeDoc: WorksheetDocument;
  updateActiveDoc: (updater: (doc: WorksheetDocument) => WorksheetDocument) => void;
}

export function WorksheetHeaderPanel({
  activeDoc,
  updateActiveDoc,
}: WorksheetHeaderPanelProps) {
  const [headerExpanded, setHeaderExpanded] = useState(true);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
      <button
        type="button"
        onClick={() => setHeaderExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50/70"
      >
        <div className="flex items-center gap-2">
          <Settings2 className="h-4 w-4 text-slate-500" />
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Worksheet Header &amp; Layout
          </span>
        </div>
        {headerExpanded ? (
          <ChevronDown className="h-4 w-4 text-slate-400" />
        ) : (
          <ChevronRight className="h-4 w-4 text-slate-400" />
        )}
      </button>

      {headerExpanded && (
        <div className="space-y-3 border-t border-slate-100 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="text-[11px] font-medium text-slate-600">
                Title
              </span>
              <input
                type="text"
                value={activeDoc.metadata.title}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    metadata: { ...doc.metadata, title: e.target.value },
                  }))
                }
                placeholder="Untitled Worksheet"
                className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                Subtitle
              </span>
              <input
                type="text"
                value={activeDoc.metadata.subtitle ?? ""}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    metadata: {
                      ...doc.metadata,
                      subtitle: e.target.value || null,
                    },
                  }))
                }
                placeholder="e.g. Daily Mastery Check #4"
                className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                Subject
              </span>
              <input
                type="text"
                value={activeDoc.metadata.subject}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    metadata: { ...doc.metadata, subject: e.target.value },
                  }))
                }
                placeholder="e.g. Calculus II"
                className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                Date
              </span>
              <input
                type="text"
                value={activeDoc.metadata.date ?? ""}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    metadata: {
                      ...doc.metadata,
                      date: e.target.value || null,
                    },
                  }))
                }
                placeholder="YYYY-MM-DD"
                className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                Duration
              </span>
              <input
                type="text"
                value={activeDoc.metadata.duration ?? ""}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    metadata: {
                      ...doc.metadata,
                      duration: e.target.value || null,
                    },
                  }))
                }
                placeholder="e.g. 25 min"
                className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="text-[11px] font-medium text-slate-600">
                Instructions
              </span>
              <textarea
                rows={2}
                value={activeDoc.metadata.instructions ?? ""}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    metadata: {
                      ...doc.metadata,
                      instructions: e.target.value || null,
                    },
                  }))
                }
                placeholder="Brief directions for students..."
                className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
              />
            </label>
          </div>

          {/* Layout Preset Cards */}
          <LayoutPresetSelector
            preset={activeDoc.layout.preset}
            onChange={(preset) =>
              updateActiveDoc((doc) => ({
                ...doc,
                layout: { ...doc.layout, preset },
              }))
            }
          />

          {/* Layout toggles */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
            <label className="inline-flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-slate-600">
                Paper
              </span>
              <select
                value={activeDoc.layout.paper_size}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    layout: {
                      ...doc.layout,
                      paper_size: e.target.value as PaperSize,
                    },
                  }))
                }
                className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
              >
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
              </select>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activeDoc.metadata.show_student_header}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    metadata: {
                      ...doc.metadata,
                      show_student_header: e.target.checked,
                    },
                  }))
                }
                className="rounded border-slate-300 text-slate-900"
              />
              <span>Show Student Header</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activeDoc.layout.interactive_forms}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    layout: {
                      ...doc.layout,
                      interactive_forms: e.target.checked,
                    },
                  }))
                }
                className="rounded border-slate-300 text-slate-900"
              />
              <span>Fillable PDF Forms</span>
            </label>

            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={activeDoc.layout.print_grayscale_safe}
                onChange={(e) =>
                  updateActiveDoc((doc) => ({
                    ...doc,
                    layout: {
                      ...doc.layout,
                      print_grayscale_safe: e.target.checked,
                    },
                  }))
                }
                className="rounded border-slate-300 text-slate-900"
              />
              <span>Grayscale-Safe Print</span>
            </label>
          </div>

          {activeDoc.metadata.show_student_header && (
            <StudentHeaderFieldsEditor
              fields={activeDoc.layout.student_header_fields}
              onChange={(student_header_fields) =>
                updateActiveDoc((doc) => ({
                  ...doc,
                  layout: { ...doc.layout, student_header_fields },
                }))
              }
            />
          )}

          <AnswerLayoutOptions
            layout={activeDoc.layout}
            onChange={(patch) =>
              updateActiveDoc((doc) => ({
                ...doc,
                layout: { ...doc.layout, ...patch },
              }))
            }
          />

          <HeaderFooterOverrides
            activeDoc={activeDoc}
            updateActiveDoc={updateActiveDoc}
          />
        </div>
      )}
    </div>
  );
}
