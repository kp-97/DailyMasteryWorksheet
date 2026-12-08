import { FolderPlus, Plus, Search, Tag, Upload, X } from "lucide-react";

interface SidebarFiltersProps {
  query: string;
  onQueryChange: (next: string) => void;
  subjects: string[];
  selectedSubject: string;
  onSubjectChange: (next: string) => void;
  tags: string[];
  selectedTag: string;
  onTagChange: (next: string) => void;
  isFilterActive: boolean;
  filteredCount: number;
  totalCount: number;
  onClearFilters: () => void;
  onCreateWorksheet: () => void;
  onStartCreateRootFolder: () => void;
  onImportWorksheet: () => void;
  importFileInputRef: React.RefObject<HTMLInputElement | null>;
  onImportFileSelected: (text: string) => void;
}

export function SidebarFilters({
  query,
  onQueryChange,
  subjects,
  selectedSubject,
  onSubjectChange,
  tags,
  selectedTag,
  onTagChange,
  isFilterActive,
  filteredCount,
  totalCount,
  onClearFilters,
  onCreateWorksheet,
  onStartCreateRootFolder,
  onImportWorksheet,
  importFileInputRef,
  onImportFileSelected,
}: SidebarFiltersProps) {
  return (
    <div className="space-y-2.5 border-b border-slate-200 p-3">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onCreateWorksheet}
          className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          New Worksheet
        </button>
        <button
          type="button"
          title="New Folder"
          aria-label="New Folder"
          onClick={onStartCreateRootFolder}
          className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          title="Import Worksheet (.dmw.json)"
          aria-label="Import"
          onClick={onImportWorksheet}
          className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
        >
          <Upload className="h-3.5 w-3.5" />
        </button>
        <input
          ref={importFileInputRef}
          type="file"
          accept=".dmw.json,.json,application/json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            void file.text().then(onImportFileSelected);
          }}
        />
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search library..."
          className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
        />
      </div>

      {(subjects.length > 0 || tags.length > 0 || isFilterActive) && (
        <div className="space-y-2">
          {subjects.length > 0 && (
            <select
              aria-label="Filter by subject"
              value={selectedSubject}
              onChange={(e) => onSubjectChange(e.target.value)}
              className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700 focus:border-slate-400 focus:bg-white focus:outline-none"
            >
              <option value="">All subjects</option>
              {subjects.map((subject) => (
                <option key={subject} value={subject}>
                  {subject}
                </option>
              ))}
            </select>
          )}

          {tags.length > 0 && (
            <div
              aria-label="Filter by tag"
              className="flex flex-wrap items-center gap-1"
            >
              {tags.map((tag) => {
                const active =
                  selectedTag.toLowerCase() === tag.toLowerCase();
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onTagChange(active ? "" : tag)}
                    className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                      active
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Tag className="h-2.5 w-2.5 shrink-0" />
                    <span className="max-w-[110px] truncate">{tag}</span>
                  </button>
                );
              })}
            </div>
          )}

          {isFilterActive && (
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">
                {filteredCount} of {totalCount}
              </span>
              <button
                type="button"
                onClick={onClearFilters}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-3 w-3" />
                Clear filters
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
