import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Layers,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { useWorksheetStore } from "../store/useWorksheetStore";
import type { Folder, WorksheetSummary } from "../types/worksheet";

interface SidebarProps {
  onOpenMcpModal: () => void;
}

interface ContextMenuState {
  x: number;
  y: number;
  folderId: string | null;
}

export function Sidebar({ onOpenMcpModal }: SidebarProps) {
  const summaries = useWorksheetStore((s) => s.summaries);
  const folders = useWorksheetStore((s) => s.folders);
  const activeId = useWorksheetStore((s) => s.activeDoc?.id ?? null);
  const loadingLibrary = useWorksheetStore((s) => s.loadingLibrary);
  const selectWorksheet = useWorksheetStore((s) => s.selectWorksheet);
  const createNewWorksheet = useWorksheetStore((s) => s.createNewWorksheet);
  const duplicateExisting = useWorksheetStore((s) => s.duplicateExisting);
  const deleteExisting = useWorksheetStore((s) => s.deleteExisting);
  const createNewFolder = useWorksheetStore((s) => s.createNewFolder);
  const renameExistingFolder = useWorksheetStore((s) => s.renameExistingFolder);
  const deleteExistingFolder = useWorksheetStore((s) => s.deleteExistingFolder);
  const moveWorksheet = useWorksheetStore((s) => s.moveWorksheet);

  const [query, setQuery] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);
  const [collapsedFolders, setCollapsedFolders] = useState<Record<string, boolean>>({});

  // Context menu
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  // Inline create / rename folder state
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderDraft, setRenameFolderDraft] = useState("");

  // HTML5 drag-and-drop state
  const [draggingWorksheetId, setDraggingWorksheetId] = useState<string | null>(null);
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  const newFolderInputRef = useRef<HTMLInputElement | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const createHandledRef = useRef(false);
  const renameHandledRef = useRef(false);

  useEffect(() => {
    if (creatingFolder) {
      newFolderInputRef.current?.focus();
    }
  }, [creatingFolder]);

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

  const filtered = useMemo(() => {
    if (!trimmedQuery) return summaries;
    return summaries.filter(
      (s) =>
        s.title.toLowerCase().includes(trimmedQuery) ||
        s.subject.toLowerCase().includes(trimmedQuery) ||
        s.tags.some((t) => t.toLowerCase().includes(trimmedQuery))
    );
  }, [summaries, trimmedQuery]);

  const folderIdSet = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);

  const worksheetsByFolder = useMemo(() => {
    const map = new Map<string, WorksheetSummary[]>();
    for (const f of folders) {
      map.set(f.id, []);
    }
    const unfiled: WorksheetSummary[] = [];
    for (const ws of filtered) {
      if (ws.folder_id && folderIdSet.has(ws.folder_id)) {
        map.get(ws.folder_id)!.push(ws);
      } else {
        unfiled.push(ws);
      }
    }
    return { map, unfiled };
  }, [filtered, folders, folderIdSet]);

  const openContextMenu = (e: React.MouseEvent, folderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 176;
    const menuHeight = folderId ? 124 : 48;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), folderId });
  };

  const startCreateFolder = () => {
    setContextMenu(null);
    setRenamingFolderId(null);
    createHandledRef.current = false;
    setNewFolderName("");
    setCreatingFolder(true);
  };

  const commitCreateFolder = async () => {
    if (createHandledRef.current) return;
    createHandledRef.current = true;
    const name = newFolderName.trim();
    setCreatingFolder(false);
    setNewFolderName("");
    if (!name) return;
    const created = await createNewFolder(name);
    if (created) {
      setCollapsedFolders((prev) => ({ ...prev, [created.id]: false }));
    }
  };

  const cancelCreateFolder = () => {
    createHandledRef.current = true;
    setCreatingFolder(false);
    setNewFolderName("");
  };

  const startRenameFolder = (folder: Folder) => {
    setContextMenu(null);
    setCreatingFolder(false);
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

  const toggleFolder = (folderId: string) => {
    setCollapsedFolders((prev) => ({
      ...prev,
      [folderId]: !prev[folderId],
    }));
  };

  const handleDropOnFolder = (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    const wsId = e.dataTransfer.getData("text/plain") || draggingWorksheetId;
    setDragOverTarget(null);
    setDraggingWorksheetId(null);
    if (!wsId) return;

    const current = summaries.find((s) => s.id === wsId);
    const currentFolder = current?.folder_id ?? null;
    if (currentFolder === folderId) return;

    if (folderId) {
      setCollapsedFolders((prev) => ({ ...prev, [folderId]: false }));
    }
    void moveWorksheet(wsId, folderId);
  };

  const renderWorksheetItem = (item: WorksheetSummary) => {
    const isActive = item.id === activeId;
    const isConfirming = confirmDeleteId === item.id;
    const isDragging = draggingWorksheetId === item.id;

    return (
      <li
        key={item.id}
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("text/plain", item.id);
          e.dataTransfer.effectAllowed = "move";
          setDraggingWorksheetId(item.id);
        }}
        onDragEnd={() => {
          setDraggingWorksheetId(null);
          setDragOverTarget(null);
        }}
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

  const visibleFolders = useMemo(() => {
    if (!trimmedQuery) return folders;
    return folders.filter((f) => {
      const items = worksheetsByFolder.map.get(f.id) ?? [];
      return items.length > 0 || f.name.toLowerCase().includes(trimmedQuery);
    });
  }, [folders, trimmedQuery, worksheetsByFolder]);

  const contextFolder = contextMenu?.folderId
    ? folders.find((f) => f.id === contextMenu.folderId) ?? null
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
            onClick={startCreateFolder}
            className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-600 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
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
      </div>

      <div
        className="flex-1 overflow-y-auto p-2"
        onContextMenu={(e) => openContextMenu(e, null)}
      >
        {creatingFolder && (
          <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50/50 px-2 py-1.5">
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
              placeholder="Folder name..."
              className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        )}

        {loadingLibrary && summaries.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-400">
            Loading worksheets...
          </p>
        ) : filtered.length === 0 && visibleFolders.length === 0 && !creatingFolder ? (
          <div className="px-3 py-8 text-center">
            <FileText className="mx-auto h-6 w-6 text-slate-300" />
            <p className="mt-2 text-xs text-slate-500">
              {query ? "No matching worksheets." : "No worksheets yet."}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {/* Collapsible Folders */}
            {visibleFolders.length > 0 && (
              <div className="space-y-1.5">
                {visibleFolders.map((folder) => {
                  const items = worksheetsByFolder.map.get(folder.id) ?? [];
                  const isCollapsed = trimmedQuery
                    ? false
                    : Boolean(collapsedFolders[folder.id]);
                  const isDropTarget = dragOverTarget === folder.id;
                  const isRenaming = renamingFolderId === folder.id;
                  const isConfirmingDelete = confirmDeleteFolderId === folder.id;

                  return (
                    <div
                      key={folder.id}
                      onContextMenu={(e) => openContextMenu(e, folder.id)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverTarget !== folder.id) {
                          setDragOverTarget(folder.id);
                        }
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setDragOverTarget((prev) =>
                            prev === folder.id ? null : prev
                          );
                        }
                      }}
                      onDrop={(e) => handleDropOnFolder(e, folder.id)}
                      className={`rounded-lg border transition ${
                        isDropTarget
                          ? "border-blue-400 bg-blue-50/70 ring-2 ring-blue-400/40"
                          : "border-slate-200/80 bg-slate-50/50"
                      }`}
                    >
                      <div className="group flex items-center gap-1 px-2 py-1.5">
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
                          <button
                            type="button"
                            onClick={() => toggleFolder(folder.id)}
                            className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-slate-700"
                          >
                            {folder.name}
                          </button>
                        )}

                        <span className="shrink-0 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                          {items.length}
                        </span>
                      </div>

                      {isConfirmingDelete && (
                        <div className="border-t border-slate-200 bg-rose-50/80 px-2 py-1.5 text-[11px]">
                          <p className="font-medium text-rose-800">
                            Delete folder? Worksheets move to Unfiled.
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
                        <div className="px-1.5 pb-1.5">
                          {items.length === 0 ? (
                            <p className="rounded border border-dashed border-slate-200 px-2 py-2 text-center text-[11px] text-slate-400">
                              Drop worksheets here
                            </p>
                          ) : (
                            <ul className="space-y-1">
                              {items.map(renderWorksheetItem)}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Unfiled / Root Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = "move";
                if (dragOverTarget !== "root") {
                  setDragOverTarget("root");
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setDragOverTarget((prev) => (prev === "root" ? null : prev));
                }
              }}
              onDrop={(e) => handleDropOnFolder(e, null)}
              className={`rounded-lg transition ${
                dragOverTarget === "root"
                  ? "border border-blue-400 bg-blue-50/70 p-1.5 ring-2 ring-blue-400/40"
                  : folders.length > 0
                    ? "p-0.5"
                    : ""
              }`}
            >
              {(folders.length > 0 || draggingWorksheetId !== null) && (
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
                    Drop here to move out of folder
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
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
        >
          <Bot className="h-4 w-4 text-slate-600" />
          Connect AI Agent (MCP)
        </button>
      </div>

      {/* Custom Context Menu */}
      {contextMenu && (
        <div
          role="menu"
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={startCreateFolder}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
          >
            <FolderPlus className="h-3.5 w-3.5 text-slate-500" />
            New Folder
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
