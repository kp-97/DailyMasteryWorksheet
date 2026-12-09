import { useCallback, useEffect, useState } from "react";
import { BookMarked, Plus, Search, Trash2, X } from "lucide-react";
import {
  deleteLibraryBlock,
  listLibraryBlocks,
  prepareLibraryBlockInsert,
  saveBlockToLibrary,
} from "../../lib/api";
import type { Block, BlockType, LibraryBlock } from "../../types/worksheet";
import { BLOCK_META, blockSummaryLine } from "./blockFactory";

export function BlockLibraryModal({
  open,
  worksheetId,
  existingBlockIds,
  onClose,
  onInsertBlock,
}: {
  open: boolean;
  worksheetId: string;
  existingBlockIds: string[];
  onClose: () => void;
  onInsertBlock: (block: Block) => void;
}) {
  const [items, setItems] = useState<LibraryBlock[]>([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listLibraryBlocks(
        query || undefined,
        undefined,
        typeFilter || undefined
      );
      setItems(list);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [query, typeFilter]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  if (!open) return null;

  const handleInsert = async (item: LibraryBlock) => {
    setError(null);
    try {
      const freshBlock = await prepareLibraryBlockInsert(
        item.id,
        worksheetId,
        existingBlockIds
      );
      onInsertBlock(freshBlock);
      onClose();
    } catch (err) {
      setError(String(err));
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await deleteLibraryBlock(id);
      setItems((prev) => prev.filter((b) => b.id !== id));
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-indigo-600" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Reusable Block Library & Question Bank
              </h3>
              <p className="text-[11px] text-slate-500">
                Insert saved definitions, questions, explanations, or diagrams
                with a fresh unique block ID.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, subject, tags, or content..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
          >
            <option value="">All Types</option>
            <option value="question">Question</option>
            <option value="definition">Definition</option>
            <option value="explanation">Explanation</option>
            <option value="answer">Answer</option>
            <option value="diagram">Diagram</option>
            <option value="section">Section</option>
          </select>
        </div>

        {error && (
          <div className="mx-4 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <p className="py-8 text-center text-xs text-slate-500">
              Loading saved blocks...
            </p>
          ) : items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center">
              <p className="text-xs font-medium text-slate-700">
                No saved blocks yet
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Click the bookmark icon on any block card in the editor to save
                it to your reusable library.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => {
                const meta = BLOCK_META[item.block_type as BlockType] ?? BLOCK_META.question;
                return (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-slate-300"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <span className="truncate text-xs font-semibold text-slate-900">
                          {item.title}
                        </span>
                        {item.subject && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                            {item.subject}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-600">
                        {blockSummaryLine(item.block)}
                      </p>
                      {item.tags.length > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {item.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] text-indigo-700"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleInsert(item)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
                      >
                        <Plus className="h-3 w-3" />
                        Insert
                      </button>
                      <button
                        type="button"
                        title="Delete from library"
                        onClick={() => void handleDelete(item.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SaveToLibraryModal({
  block,
  defaultSubject,
  defaultTags,
  sourceWorksheetId,
  onClose,
  onSaved,
}: {
  block: Block | null;
  defaultSubject: string;
  defaultTags: string[];
  sourceWorksheetId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState(defaultSubject);
  const [tagsRaw, setTagsRaw] = useState(defaultTags.join(", "));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!block) return;
    setTitle(blockSummaryLine(block).slice(0, 80));
    setSubject(defaultSubject);
    setTagsRaw(defaultTags.join(", "));
    setError(null);
  }, [block, defaultSubject, defaultTags]);

  if (!block) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const tags = tagsRaw
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      await saveBlockToLibrary(
        title.trim() || `Saved ${block.type}`,
        subject.trim(),
        tags,
        block,
        sourceWorksheetId
      );
      onSaved();
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <form
        onSubmit={handleSave}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2">
            <BookMarked className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Save Block to Library
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          {error && (
            <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-700">
              {error}
            </div>
          )}
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Title</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Subject</span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Calculus, Physics"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">
              Tags (comma-separated)
            </span>
            <input
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="e.g. derivatives, midterm, review"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
            />
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save to Library"}
          </button>
        </div>
      </form>
    </div>
  );
}
