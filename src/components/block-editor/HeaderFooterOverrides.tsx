import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Alignment, WorksheetDocument } from "../../types/worksheet";

interface HeaderFooterOverridesProps {
  activeDoc: WorksheetDocument;
  updateActiveDoc: (updater: (doc: WorksheetDocument) => WorksheetDocument) => void;
}

export function HeaderFooterOverrides({
  activeDoc,
  updateActiveDoc,
}: HeaderFooterOverridesProps) {
  const [expanded, setExpanded] = useState(false);
  const pageNumberAlignment: Alignment =
    activeDoc.layout.page_number_alignment ?? "right";

  const hasCustom = Boolean(
    activeDoc.metadata.header_left ||
      activeDoc.metadata.header_center ||
      activeDoc.metadata.header_right ||
      activeDoc.metadata.footer_left ||
      activeDoc.metadata.footer_center ||
      activeDoc.metadata.footer_right ||
      pageNumberAlignment !== "right"
  );

  return (
    <div className="border-t border-slate-100 pt-3">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between rounded-md py-1 text-left text-xs font-medium text-slate-600 hover:text-slate-900"
      >
        <span className="flex items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          )}
          <span>Header &amp; Footer</span>
          {hasCustom && (
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
              Custom
            </span>
          )}
        </span>
        <span className="text-[11px] font-normal text-slate-400">
          Leave blank for defaults
        </span>
      </button>

      {expanded && (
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
  );
}
