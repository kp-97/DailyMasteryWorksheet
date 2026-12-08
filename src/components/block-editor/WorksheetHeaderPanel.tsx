import { useState } from "react";
import { ChevronDown, ChevronRight, Settings2 } from "lucide-react";
import type { Alignment, PaperSize, WorksheetDocument } from "../../types/worksheet";
import { AnswerLayoutOptions } from "./AnswerLayoutOptions";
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
  const [headerFooterExpanded, setHeaderFooterExpanded] = useState(false);
  const pageNumberAlignment: Alignment =
    activeDoc.layout.page_number_alignment ?? "right";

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

          {/* Collapsible Header & Footer overrides */}
          <div className="border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setHeaderFooterExpanded((v) => !v)}
              className="flex w-full items-center justify-between rounded-md py-1 text-left text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <span className="flex items-center gap-1.5">
                {headerFooterExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                )}
                <span>Header &amp; Footer</span>
                {(activeDoc.metadata.header_left ||
                  activeDoc.metadata.header_center ||
                  activeDoc.metadata.header_right ||
                  activeDoc.metadata.footer_left ||
                  activeDoc.metadata.footer_center ||
                  activeDoc.metadata.footer_right ||
                  pageNumberAlignment !== "right") && (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                    Custom
                  </span>
                )}
              </span>
              <span className="text-[11px] font-normal text-slate-400">
                Leave blank for defaults
              </span>
            </button>

            {headerFooterExpanded && (
              <div className="mt-2.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-100 bg-slate-50/70 px-2.5 py-2">
                  <span className="text-[11px] font-medium text-slate-600">
                    Page Number Alignment (Footer)
                  </span>
                  <div
                    role="group"
                    aria-label="Footer page number alignment"
                    className="inline-flex rounded-md border border-slate-200 bg-white p-0.5"
                  >
                    {(
                      [
                        { value: "left", label: "Left" },
                        { value: "center", label: "Center" },
                        { value: "right", label: "Right" },
                      ] as const
                    ).map((option) => {
                      const active = pageNumberAlignment === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            updateActiveDoc((doc) => ({
                              ...doc,
                              layout: {
                                ...doc.layout,
                                page_number_alignment: option.value,
                              },
                            }))
                          }
                          className={`rounded px-2.5 py-0.5 text-[11px] font-medium transition ${
                            active
                              ? "bg-slate-900 text-white"
                              : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    Header Left
                  </span>
                  <input
                    type="text"
                    value={activeDoc.metadata.header_left ?? ""}
                    onChange={(e) =>
                      updateActiveDoc((doc) => ({
                        ...doc,
                        metadata: {
                          ...doc.metadata,
                          header_left: e.target.value || null,
                        },
                      }))
                    }
                    placeholder="Default: title"
                    className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    Header Center
                  </span>
                  <input
                    type="text"
                    value={activeDoc.metadata.header_center ?? ""}
                    onChange={(e) =>
                      updateActiveDoc((doc) => ({
                        ...doc,
                        metadata: {
                          ...doc.metadata,
                          header_center: e.target.value || null,
                        },
                      }))
                    }
                    placeholder="Default: blank"
                    className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    Header Right
                  </span>
                  <input
                    type="text"
                    value={activeDoc.metadata.header_right ?? ""}
                    onChange={(e) =>
                      updateActiveDoc((doc) => ({
                        ...doc,
                        metadata: {
                          ...doc.metadata,
                          header_right: e.target.value || null,
                        },
                      }))
                    }
                    placeholder="Default: mode"
                    className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    Footer Left
                  </span>
                  <input
                    type="text"
                    value={activeDoc.metadata.footer_left ?? ""}
                    onChange={(e) =>
                      updateActiveDoc((doc) => ({
                        ...doc,
                        metadata: {
                          ...doc.metadata,
                          footer_left: e.target.value || null,
                        },
                      }))
                    }
                    placeholder={
                      pageNumberAlignment === "left"
                        ? "Default: Page X of Y"
                        : "Default: subject"
                    }
                    className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    Footer Center
                  </span>
                  <input
                    type="text"
                    value={activeDoc.metadata.footer_center ?? ""}
                    onChange={(e) =>
                      updateActiveDoc((doc) => ({
                        ...doc,
                        metadata: {
                          ...doc.metadata,
                          footer_center: e.target.value || null,
                        },
                      }))
                    }
                    placeholder={
                      pageNumberAlignment === "center"
                        ? "Default: Page X of Y"
                        : "Default: blank"
                    }
                    className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] font-medium text-slate-600">
                    Footer Right
                  </span>
                  <input
                    type="text"
                    value={activeDoc.metadata.footer_right ?? ""}
                    onChange={(e) =>
                      updateActiveDoc((doc) => ({
                        ...doc,
                        metadata: {
                          ...doc.metadata,
                          footer_right: e.target.value || null,
                        },
                      }))
                    }
                    placeholder={
                      pageNumberAlignment === "right"
                        ? "Default: Page X of Y"
                        : pageNumberAlignment === "left"
                          ? "Default: subject"
                          : "Default: blank"
                    }
                    className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                  />
                </label>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
