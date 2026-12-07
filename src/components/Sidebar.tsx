import { useMemo, useState } from "react";
import {
  Bot,
  Copy,
  FileText,
  Layers,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useWorksheetStore } from "../store/useWorksheetStore";

interface SidebarProps {
  onOpenMcpModal: () => void;
}

export function Sidebar({ onOpenMcpModal }: SidebarProps) {
  const summaries = useWorksheetStore((s) => s.summaries);
  const activeId = useWorksheetStore((s) => s.activeDoc?.id ?? null);
  const loadingLibrary = useWorksheetStore((s) => s.loadingLibrary);
  const selectWorksheet = useWorksheetStore((s) => s.selectWorksheet);
  const createNewWorksheet = useWorksheetStore((s) => s.createNewWorksheet);
  const duplicateExisting = useWorksheetStore((s) => s.duplicateExisting);
  const deleteExisting = useWorksheetStore((s) => s.deleteExisting);

  const [query, setQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return summaries;
    return summaries.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.subject.toLowerCase().includes(q) ||
        s.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [summaries, query]);

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="space-y-2.5 border-b border-slate-200 p-3">
        <button
          type="button"
          onClick={() => void createNewWorksheet()}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          New Worksheet
        </button>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search library..."
            className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2">
        {loadingLibrary && summaries.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-400">
            Loading worksheets...
          </p>
        ) : filtered.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <FileText className="mx-auto h-6 w-6 text-slate-300" />
            <p className="mt-2 text-xs text-slate-500">
              {query ? "No matching worksheets." : "No worksheets yet."}
            </p>
          </div>
        ) : (
          <ul className="space-y-1">
            {filtered.map((item) => {
              const isActive = item.id === activeId;
              const isConfirming = confirmDeleteId === item.id;
              return (
                <li
                  key={item.id}
                  className={`group rounded-lg border transition ${
                    isActive
                      ? "border-slate-300 bg-slate-100/90"
                      : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-start gap-1 p-2">
                    <button
                      type="button"
                      onClick={() => void selectWorksheet(item.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {item.title || "Untitled Worksheet"}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        {item.subject && (
                          <span className="truncate rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200">
                            {item.subject}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-0.5">
                          <Layers className="h-3 w-3 text-slate-400" />
                          {item.block_count}
                        </span>
                        <span className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[10px] text-slate-600">
                          r{item.revision}
                        </span>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        title="Duplicate worksheet"
                        onClick={() => void duplicateExisting(item.id)}
                        className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-800"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Delete worksheet"
                        onClick={() =>
                          setConfirmDeleteId(isConfirming ? null : item.id)
                        }
                        className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isConfirming && (
                    <div className="flex items-center justify-between border-t border-slate-200 bg-rose-50/70 px-2 py-1.5 text-[11px]">
                      <span className="font-medium text-rose-800">Delete?</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            void deleteExisting(item.id);
                          }}
                          className="rounded bg-rose-600 px-2 py-0.5 font-medium text-white hover:bg-rose-700"
                        >
                          Confirm
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-200 p-3">
        <button
          type="button"
          onClick={onOpenMcpModal}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
        >
          <Bot className="h-4 w-4 text-slate-600" />
          Connect AI Agent (MCP)
        </button>
      </div>
    </aside>
  );
}
