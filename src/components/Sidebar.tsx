import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerLeftUp,
  FileText,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  extractUniqueSubjects,
  extractUniqueTags,
  filterWorksheetSummaries,
  hasActiveLibraryFilter,
} from "../lib/libraryFilter";
import { isTauriRuntime } from "../lib/releases";
import { useWorksheetStore } from "../store/useWorksheetStore";
import type { Folder, WorksheetSummary } from "../types/worksheet";

interface SidebarProps {
  onOpenMcpModal: () => void;
  mcpEnabled?: boolean;
}

interface ContextMenuState {
  x: number;
  y: number;
  folderId: string | null;
}

type DragItem =
  | { kind: "worksheet"; id: string }
  | { kind: "folder"; id: string };

export function Sidebar({ onOpenMcpModal, mcpEnabled = true }: SidebarProps) {
  const summaries = useWorksheetStore((s) => s.summaries);
  const folders = useWorksheetStore((s) => s.folders);
  const activeId = useWorksheetStore((s) => s.activeDoc?.id ?? null);
  const loadingLibrary = useWorksheetStore((s) => s.loadingLibrary);
  const selectWorksheet = useWorksheetStore((s) => s.selectWorksheet);
  const createNewWorksheet = useWorksheetStore((s) => s.createNewWorksheet);
  const importWorksheetFromPath = useWorksheetStore((s) => s.importWorksheetFromPath);
  const duplicateExisting = useWorksheetStore((s) => s.duplicateExisting);
  const deleteExisting = useWorksheetStore((s) => s.deleteExisting);
  const createNewFolder = useWorksheetStore((s) => s.createNewFolder);
  const renameExistingFolder = useWorksheetStore((s) => s.renameExistingFolder);
  const moveExistingFolder = useWorksheetStore((s) => s.moveExistingFolder);
  const deleteExistingFolder = useWorksheetStore((s) => s.deleteExistingFolder);
  const moveWorksheet = useWorksheetStore((s) => s.moveWorksheet);

  const [query, setQuery] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("");
  const [selectedTag, setSelectedTag] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});

  // Context menu
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Inline create / rename folder state (`creatingFolderParent` is undefined when not creating,
  // null for root folder, or a folderId for an embedded subfolder)
  const [creatingFolderParent, setCreatingFolderParent] = useState<
    string | null | undefined
  >(undefined);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState("");

  // Pointer-based drag-and-drop state (works reliably in Tauri v2 WebView2 on Windows)
  const [draggingItem, setDraggingItem] = useState<DragItem | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [dragLabel, setDragLabel] = useState<string>("");
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);
  const pendingDragRef = useRef<{
    item: DragItem;
    label: string;
    startX: number;
    startY: number;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const newFolderInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const createHandledRef = useRef(false);
  const renameHandledRef = useRef(false);

  const isCreatingFolder = creatingFolderParent !== undefined;

  useEffect(() => {
    if (isCreatingFolder) {
      newFolderInputRef.current?.focus();
    }
  }, [isCreatingFolder, creatingFolderParent]);

  useEffect(() => {
    if (renamingFolderId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingFolderId]);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [contextMenu]);

  const trimmedQuery = query.trim().toLowerCase();

  const subjects = useMemo(() => extractUniqueSubjects(summaries), [summaries]);
  const tags = useMemo(() => extractUniqueTags(summaries), [summaries]);

  useEffect(() => {
    if (
      !loadingLibrary &&
      selectedSubject &&
      !subjects.some((s) => s.toLowerCase() === selectedSubject.toLowerCase())
    ) {
      setSelectedSubject("");
    }
  }, [loadingLibrary, selectedSubject, subjects]);

  useEffect(() => {
    if (
      !loadingLibrary &&
      selectedTag &&
      !tags.some((t) => t.toLowerCase() === selectedTag.toLowerCase())
    ) {
      setSelectedTag("");
    }
  }, [loadingLibrary, selectedTag, tags]);

  const activeFilter = useMemo(
    () => ({
      query,
      subject: selectedSubject,
      tag: selectedTag,
    }),
    [query, selectedSubject, selectedTag]
  );

  const isFilterActive = hasActiveLibraryFilter(activeFilter);

  const clearFilters = () => {
    setQuery("");
    setSelectedSubject("");
    setSelectedTag("");
  };

  const filtered = useMemo(
    () => filterWorksheetSummaries(summaries, activeFilter),
    [summaries, activeFilter]
  );

  const folderById = useMemo(() => {
    const map = new Map<string, Folder>();
    for (const f of folders) map.set(f.id, f);
    return map;
  }, [folders]);

  const childFoldersByParent = useMemo(() => {
    const map = new Map<string | null, Folder[]>();
    map.set(null, []);
    for (const f of folders) {
      const parentKey =
        f.parent_id && folderById.has(f.parent_id) ? f.parent_id : null;
      const list = map.get(parentKey) ?? [];
      list.push(f);
      map.set(parentKey, list);
    }
    return map;
  }, [folders, folderById]);

  const worksheetsByFolder = useMemo(() => {
    const map = new Map<string, WorksheetSummary[]>();
    for (const f of folders) {
      map.set(f.id, []);
    }
    const unfiled: WorksheetSummary[] = [];
    for (const ws of filtered) {
      if (ws.folder_id && folderById.has(ws.folder_id)) {
        map.get(ws.folder_id)!.push(ws);
      } else {
        unfiled.push(ws);
      }
    }
    return { map, unfiled };
  }, [filtered, folders, folderById]);

  const isDescendantFolder = (
    ancestorId: string,
    candidateId: string | null
  ): boolean => {
    let cursor = candidateId;
    const visited = new Set<string>();
    while (cursor && !visited.has(cursor)) {
      if (cursor === ancestorId) return true;
      visited.add(cursor);
      cursor = folderById.get(cursor)?.parent_id ?? null;
    }
    return false;
  };

  const countSubtreeWorksheets = (folderId: string): number => {
    const visited = new Set<string>();
    const walk = (id: string): number => {
      if (visited.has(id)) return 0;
      visited.add(id);
      let total = (worksheetsByFolder.map.get(id) ?? []).length;
      for (const child of childFoldersByParent.get(id) ?? []) {
        total += walk(child.id);
      }
      return total;
    };
    return walk(folderId);
  };

  const folderMatchesSearch = (folderId: string): boolean => {
    if (!isFilterActive) return true;
    const hasFacetFilter = Boolean(selectedSubject || selectedTag);
    const visited = new Set<string>();
    const walk = (id: string): boolean => {
      if (visited.has(id)) return false;
      visited.add(id);
      if (!hasFacetFilter && trimmedQuery) {
        const folder = folderById.get(id);
        if (folder && folder.name.toLowerCase().includes(trimmedQuery)) {
          return true;
        }
      }
      if ((worksheetsByFolder.map.get(id) ?? []).length > 0) return true;
      return (childFoldersByParent.get(id) ?? []).some((c) => walk(c.id));
    };
    return walk(folderId);
  };

  const openContextMenu = (e: React.MouseEvent, folderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 188;
    const menuHeight = folderId ? 156 : 48;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), folderId });
  };

  const startCreateFolder = (parentId: string | null) => {
    setContextMenu(null);
    setRenamingFolderId(null);
    createHandledRef.current = false;
    setNewFolderName("");
    if (parentId) {
      setCollapsedFolders((prev) => ({ ...prev, [parentId]: false }));
    }
    setCreatingFolderParent(parentId);
  };

  const commitCreateFolder = async () => {
    if (createHandledRef.current) return;
    createHandledRef.current = true;
    const parentId = creatingFolderParent ?? null;
    const name = newFolderName.trim();
    setCreatingFolderParent(undefined);
    setNewFolderName("");
    if (!name) return;
    const created = await createNewFolder(name, parentId);
    if (created) {
      setCollapsedFolders((prev) => ({ ...prev, [created.id]: false }));
    }
  };

  const cancelCreateFolder = () => {
    createHandledRef.current = true;
    setCreatingFolderParent(undefined);
    setNewFolderName("");
  };

  const startRenameFolder = (folder: Folder) => {
    setContextMenu(null);
    setCreatingFolderParent(undefined);
    setConfirmDeleteFolderId(null);
    renameHandledRef.current = false;
    setRenamingFolderId(folder.id);
    setRenameFolderDraft(folder.name);
  };

  const commitRenameFolder = async () => {
    if (renameHandledRef.current) return;
    renameHandledRef.current = true;
    const id = renamingFolderId;
    const name = renameFolderDraft.trim();
    setRenamingFolderId(null);
    setRenameFolderDraft("");
    if (!id || !name) return;
    await renameExistingFolder(id, name);
  };

  const cancelRenameFolder = () => {
    renameHandledRef.current = true;
    setRenamingFolderId(null);
    setRenameFolderDraft("");
  };

  const handleImportWorksheet = async () => {
    if (isTauriRuntime()) {
      const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
      const selected = await openDialog({
        multiple: false,
        title: "Import Worksheet (.dmw.json)",
        filters: [
          { name: "DailyMasteryWorksheet", extensions: ["dmw.json", "json"] },
        ],
      });
      if (!selected || Array.isArray(selected)) return;
      await importWorksheetFromPath(selected);
    } else {
      importFileInputRef.current?.click();
    }
  };

  const toggleFolder = (folderId: string) => {
    setCollapsedFolders((prev) => ({
      ...prev,
      [folderId]: !prev[folderId],
    }));
  };

  const executeDrop = (item: DragItem, targetFolderId: string | null) => {
    if (item.kind === "worksheet") {
      const current = summaries.find((s) => s.id === item.id);
      const currentFolder = current?.folder_id ?? null;
      if (currentFolder === targetFolderId) return;
      if (targetFolderId) {
        setCollapsedFolders((prev) => ({ ...prev, [targetFolderId]: false }));
      }
      void moveWorksheet(item.id, targetFolderId);
    } else {
      const draggedFolder = folderById.get(item.id);
      if (!draggedFolder) return;
      const currentParent = draggedFolder.parent_id ?? null;
      if (currentParent === targetFolderId) return;
      if (
        targetFolderId === item.id ||
        (targetFolderId && isDescendantFolder(item.id, targetFolderId))
      ) {
        return;
      }
      if (targetFolderId) {
        setCollapsedFolders((prev) => ({ ...prev, [targetFolderId]: false }));
      }
      void moveExistingFolder(item.id, targetFolderId);
    }
  };

  const findDropTargetAtPoint = (
    x: number,
    y: number,
    item: DragItem
  ): string | null => {
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      const target = (el as HTMLElement).dataset?.dropTarget;
      if (!target) continue;
      if (target === "root") return "root";
      if (item.kind === "folder") {
        if (target === item.id || isDescendantFolder(item.id, target)) {
          continue;
        }
      }
      return target;
    }
    return null;
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (pending && !draggingItem) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) >= 5) {
          setDraggingItem(pending.item);
          setDragLabel(pending.label);
          setDragPos({ x: e.clientX, y: e.clientY });
          setDragOverTarget(
            findDropTargetAtPoint(e.clientX, e.clientY, pending.item)
          );
          suppressClickRef.current = true;
        }
        return;
      }

      if (draggingItem) {
        setDragPos({ x: e.clientX, y: e.clientY });
        setDragOverTarget(
          findDropTargetAtPoint(e.clientX, e.clientY, draggingItem)
        );
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const active = draggingItem;
      pendingDragRef.current = null;
      if (!active) return;

      const hit = findDropTargetAtPoint(e.clientX, e.clientY, active);
      setDraggingItem(null);
      setDragPos(null);
      setDragLabel("");
      setDragOverTarget(null);

      if (hit) {
        executeDrop(active, hit === "root" ? null : hit);
      }
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  });

  const beginPointerDrag = (
    e: React.PointerEvent,
    item: DragItem,
    label: string
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, input")) return;
    e.stopPropagation();
    pendingDragRef.current = {
      item,
      label,
      startX: e.clientX,
      startY: e.clientY,
    };
  };

  const renderInlineCreateInput = (placeholder: string) => (
    <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50/50 px-2 py-1.5">
      <FolderIcon className="h-3.5 w-3.5 shrink-0 text-blue-600" />
      <input
        ref={newFolderInputRef}
        type="text"
        value={newFolderName}
        onChange={(e) => setNewFolderName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void commitCreateFolder();
          } else if (e.key === "Escape") {
            cancelCreateFolder();
          }
        }}
        onBlur={() => void commitCreateFolder()}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
      />
    </div>
  );

  const renderWorksheetItem = (item: WorksheetSummary) => {
    const isActive = item.id === activeId;
    const isConfirming = confirmDeleteId === item.id;
    const isDragging =
      draggingItem?.kind === "worksheet" && draggingItem.id === item.id;

    return (
      <li
        key={item.id}
        onPointerDown={(e) =>
          beginPointerDrag(
            e,
            { kind: "worksheet", id: item.id },
            item.title || "Untitled Worksheet"
          )
        }
        className={`group rounded-lg border transition ${
          isDragging
            ? "border-blue-300 bg-blue-50/40 opacity-50"
            : isActive
              ? "border-slate-300 bg-slate-100/90"
              : "border-transparent hover:border-slate-200 hover:bg-slate-50"
        }`}
      >
        <div className="flex items-start gap-1 p-2">
          <span
            title="Drag to move to a folder"
            className="mt-0.5 shrink-0 cursor-grab text-slate-300 opacity-0 transition group-hover:opacity-100 active:cursor-grabbing"
          >
            <GripVertical className="h-3.5 w-3.5" />
          </span>

          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              if (suppressClickRef.current) return;
              void selectWorksheet(item.id);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                void selectWorksheet(item.id);
              }
            }}
            className="min-w-0 flex-1 cursor-pointer select-none text-left"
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
            </div>
          </div>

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
              onClick={() => setConfirmDeleteId(isConfirming ? null : item.id)}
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
  };

  const renderFolderNode = (folder: Folder, depth: number) => {
    if (!folderMatchesSearch(folder.id)) return null;

    const items = worksheetsByFolder.map.get(folder.id) ?? [];
    const subfolders = (childFoldersByParent.get(folder.id) ?? []).filter((c) =>
      folderMatchesSearch(c.id)
    );
    const totalCount = countSubtreeWorksheets(folder.id);
    const isCollapsed = isFilterActive ? false : Boolean(collapsedFolders[folder.id]);
    const isDropTarget = dragOverTarget === folder.id;
    const isDraggingThis =
      draggingItem?.kind === "folder" && draggingItem.id === folder.id;
    const isRenaming = renamingFolderId === folder.id;
    const isConfirmingDelete = confirmDeleteFolderId === folder.id;
    const isCreatingChild = creatingFolderParent === folder.id;

    return (
      <div
        key={folder.id}
        data-drop-target={folder.id}
        onContextMenu={(e) => openContextMenu(e, folder.id)}
        className={`rounded-lg border transition ${
          isDraggingThis
            ? "border-blue-300 bg-blue-50/30 opacity-50"
            : isDropTarget
              ? "border-blue-400 bg-blue-50/70 ring-2 ring-blue-400/40"
              : depth === 0
                ? "border-slate-200/80 bg-slate-50/50"
                : "border-slate-200/70 bg-white/80"
        }`}
      >
        <div
          onPointerDown={(e) => {
            if (isRenaming) return;
            beginPointerDrag(e, { kind: "folder", id: folder.id }, folder.name);
          }}
          className="group flex cursor-grab items-center gap-1 px-2 py-1.5 active:cursor-grabbing"
        >
          <button
            type="button"
            onClick={() => toggleFolder(folder.id)}
            aria-label={isCollapsed ? "Expand folder" : "Collapse folder"}
            className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            {isCollapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>

          {isCollapsed ? (
            <FolderIcon className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          ) : (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          )}

          {isRenaming ? (
            <input
              ref={renameInputRef}
              type="text"
              value={renameFolderDraft}
              onChange={(e) => setRenameFolderDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void commitRenameFolder();
                } else if (e.key === "Escape") {
                  cancelRenameFolder();
                }
              }}
              onBlur={() => void commitRenameFolder()}
              className="min-w-0 flex-1 rounded bg-white px-1 py-0.5 text-xs font-semibold text-slate-900 ring-1 ring-blue-400 focus:outline-none"
            />
          ) : (
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (suppressClickRef.current) return;
                toggleFolder(folder.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  toggleFolder(folder.id);
                }
              }}
              className="min-w-0 flex-1 cursor-pointer select-none truncate text-left text-xs font-semibold text-slate-700"
            >
              {folder.name}
            </div>
          )}

          <span className="shrink-0 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
            {totalCount}
          </span>
        </div>

        {isConfirmingDelete && (
          <div className="border-t border-slate-200 bg-rose-50/80 px-2 py-1.5 text-[11px]">
            <p className="font-medium text-rose-800">
              Delete folder? Contents move up to{" "}
              {folder.parent_id ? "parent folder" : "Unfiled"}.
            </p>
            <div className="mt-1.5 flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteFolderId(null)}
                className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-white"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteFolderId(null);
                  void deleteExistingFolder(folder.id);
                }}
                className="rounded bg-rose-600 px-2 py-0.5 font-medium text-white hover:bg-rose-700"
              >
                Delete
              </button>
            </div>
          </div>
        )}

        {!isCollapsed && (
          <div className="space-y-1.5 pb-1.5 pl-3 pr-1.5">
            {isCreatingChild && renderInlineCreateInput("Subfolder name...")}

            {subfolders.length > 0 && (
              <div className="space-y-1.5">
                {subfolders.map((child) => renderFolderNode(child, depth + 1))}
              </div>
            )}

            {items.length > 0 ? (
              <ul className="space-y-1">{items.map(renderWorksheetItem)}</ul>
            ) : (
              subfolders.length === 0 &&
              !isCreatingChild && (
                <p className="rounded border border-dashed border-slate-200 px-2 py-2 text-center text-[11px] text-slate-400">
                  Drop worksheets or folders here
                </p>
              )
            )}
          </div>
        )}
      </div>
    );
  };

  const rootFolders = useMemo(
    () =>
      (childFoldersByParent.get(null) ?? []).filter((f) =>
        folderMatchesSearch(f.id)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      childFoldersByParent,
      isFilterActive,
      selectedSubject,
      selectedTag,
      trimmedQuery,
      worksheetsByFolder,
    ]
  );

  const contextFolder = contextMenu?.folderId
    ? folderById.get(contextMenu.folderId) ?? null
    : null;

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
      <div className="space-y-2.5 border-b border-slate-200 p-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void createNewWorksheet()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Worksheet
          </button>
          <button
            type="button"
            title="New Folder"
            aria-label="New Folder"
            onClick={() => startCreateFolder(null)}
            className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Import Worksheet (.dmw.json)"
            aria-label="Import"
            onClick={() => void handleImportWorksheet()}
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
              void file.text().then((text) => importWorksheetFromPath(text));
            }}
          />
        </div>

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

        {(subjects.length > 0 || tags.length > 0 || isFilterActive) && (
          <div className="space-y-2">
            {subjects.length > 0 && (
              <select
                aria-label="Filter by subject"
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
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
                      onClick={() => setSelectedTag(active ? "" : tag)}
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
                  {filtered.length} of {summaries.length}
                </span>
                <button
                  type="button"
                  onClick={clearFilters}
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

      <div
        data-drop-target="root"
        className="flex-1 overflow-y-auto p-2"
        onContextMenu={(e) => openContextMenu(e, null)}
      >
        {creatingFolderParent === null &&
          renderInlineCreateInput("Folder name...")}

        {loadingLibrary && summaries.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-400">
            Loading worksheets...
          </p>
        ) : filtered.length === 0 &&
          rootFolders.length === 0 &&
          !isCreatingFolder ? (
          <div className="px-3 py-8 text-center">
            <FileText className="mx-auto h-6 w-6 text-slate-300" />
            <p className="mt-2 text-xs text-slate-500">
              {isFilterActive ? "No matching worksheets." : "No worksheets yet."}
            </p>
            {isFilterActive && (
              <button
                type="button"
                onClick={clearFilters}
                className="mt-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {/* Nested Collapsible Folder Tree */}
            {rootFolders.length > 0 && (
              <div className="space-y-1.5">
                {rootFolders.map((folder) => renderFolderNode(folder, 0))}
              </div>
            )}

            {/* Unfiled / Root Drop Zone */}
            <div
              data-drop-target="root"
              className={`rounded-lg transition ${
                dragOverTarget === "root"
                  ? "border border-blue-400 bg-blue-50/70 p-1.5 ring-2 ring-blue-400/40"
                  : folders.length > 0
                    ? "p-0.5"
                    : ""
              }`}
            >
              {(folders.length > 0 || draggingItem !== null) && (
                <div className="mb-1 flex items-center justify-between px-1.5 pt-1">
                  <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Unfiled
                  </span>
                  <span className="text-[10px] font-medium text-slate-400">
                    {worksheetsByFolder.unfiled.length}
                  </span>
                </div>
              )}

              {worksheetsByFolder.unfiled.length > 0 ? (
                <ul className="space-y-1">
                  {worksheetsByFolder.unfiled.map(renderWorksheetItem)}
                </ul>
              ) : (
                folders.length > 0 && (
                  <p className="rounded-lg border border-dashed border-slate-200 px-2 py-3 text-center text-[11px] text-slate-400">
                    Drop here to move to root
                  </p>
                )
              )}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-slate-200 p-3">
        <button
          type="button"
          onClick={onOpenMcpModal}
          className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
        >
          <span className="inline-flex items-center gap-2">
            <Bot className="h-4 w-4 text-slate-600" />
            Connect AI Agent (MCP)
          </span>
          <span
            title={mcpEnabled ? "AI Agent access is On" : "AI Agent access is Off"}
            className={`inline-flex h-2 w-2 rounded-full ${
              mcpEnabled ? "bg-emerald-500" : "bg-slate-300"
            }`}
          />
        </button>
      </div>

      {/* Floating drag preview ghost */}
      {draggingItem && dragPos && (
        <div
          style={{ left: dragPos.x + 12, top: dragPos.y + 12 }}
          className="pointer-events-none fixed z-50 flex max-w-52 items-center gap-1.5 rounded-lg border border-blue-300 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-lg"
        >
          {draggingItem.kind === "folder" ? (
            <FolderIcon className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          ) : (
            <FileText className="h-3.5 w-3.5 shrink-0 text-blue-600" />
          )}
          <span className="truncate">{dragLabel}</span>
        </div>
      )}

      {/* Custom Context Menu */}
      {contextMenu && (
        <div
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => startCreateFolder(contextFolder ? contextFolder.id : null)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
          >
            <FolderPlus className="h-3.5 w-3.5 text-slate-500" />
            {contextFolder ? "New Subfolder" : "New Folder"}
          </button>

          {contextFolder && (
            <>
              <div className="my-1 border-t border-slate-100" />
              <button
                type="button"
                role="menuitem"
                onClick={() => startRenameFolder(contextFolder)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
              >
                <Pencil className="h-3.5 w-3.5 text-slate-500" />
                Rename Folder
              </button>
              {contextFolder.parent_id && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setContextMenu(null);
                    void moveExistingFolder(contextFolder.id, null);
                  }}
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                >
                  <CornerLeftUp className="h-3.5 w-3.5 text-slate-500" />
                  Move to Root
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setContextMenu(null);
                  setConfirmDeleteFolderId(contextFolder.id);
                }}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Folder
              </button>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
