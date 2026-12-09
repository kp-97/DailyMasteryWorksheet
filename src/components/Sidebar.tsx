import { useEffect, useMemo, useRef, useState } from "react";
import { Bot, ChevronsDownUp, FileText } from "lucide-react";
import {
  extractUniqueSubjects,
  extractUniqueTags,
  filterWorksheetSummaries,
  hasActiveLibraryFilter,
} from "../lib/libraryFilter";
import { isTauriRuntime } from "../lib/releases";
import { useWorksheetStore } from "../store/useWorksheetStore";
import { useSidebarDrag } from "./sidebar/useSidebarDrag";
import { useSidebarFolders } from "./sidebar/useSidebarFolders";
import { SidebarFilters } from "./sidebar/SidebarFilters";
import { WorksheetListItem } from "./sidebar/WorksheetListItem";
import {
  FolderTreeNode,
  InlineFolderCreateInput,
} from "./sidebar/FolderTreeNode";
import {
  SidebarContextMenu,
  SidebarDragGhost,
  type ContextMenuState,
} from "./sidebar/SidebarContextMenu";
import { WorkspaceBar } from "./sidebar/WorkspaceBar";

interface SidebarProps {
  onOpenMcpModal: () => void;
  onOpenSettings?: () => void;
  mcpEnabled?: boolean;
  width?: number;
}

export function Sidebar({
  onOpenMcpModal,
  onOpenSettings,
  mcpEnabled = true,
  width,
}: SidebarProps) {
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
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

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
    if (!loadingLibrary && selectedTags.length > 0) {
      const available = new Set(tags.map((t) => t.toLowerCase()));
      const pruned = selectedTags.filter((t) => available.has(t.toLowerCase()));
      if (pruned.length !== selectedTags.length) {
        setSelectedTags(pruned);
      }
    }
  }, [loadingLibrary, selectedTags, tags]);

  const toggleTag = (tag: string) => {
    const key = tag.toLowerCase();
    setSelectedTags((prev) =>
      prev.some((t) => t.toLowerCase() === key)
        ? prev.filter((t) => t.toLowerCase() !== key)
        : [...prev, tag]
    );
  };

  const activeFilter = useMemo(
    () => ({ query, subject: selectedSubject, tags: selectedTags }),
    [query, selectedSubject, selectedTags]
  );

  const isFilterActive = hasActiveLibraryFilter(activeFilter);

  const clearFilters = () => {
    setQuery("");
    setSelectedSubject("");
    setSelectedTags([]);
  };

  const filtered = useMemo(
    () => filterWorksheetSummaries(summaries, activeFilter),
    [summaries, activeFilter]
  );

  const folderState = useSidebarFolders({
    folders,
    filtered,
    isFilterActive,
    selectedSubject,
    selectedTags,
    trimmedQuery,
    createNewFolder,
    renameExistingFolder,
    onCloseContextMenu: () => setContextMenu(null),
  });

  const {
    draggingItem,
    dragPos,
    dragLabel,
    dragOverTarget,
    suppressClickRef,
    beginPointerDrag,
  } = useSidebarDrag({
    summaries,
    folderById: folderState.folderById,
    isDescendantFolder: folderState.isDescendantFolder,
    expandFolder: folderState.expandFolder,
    moveWorksheet,
    moveExistingFolder,
  });

  const openContextMenu = (e: React.MouseEvent, folderId: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    const menuWidth = 188;
    const menuHeight = folderId ? 156 : 48;
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8);
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8);
    setContextMenu({ x: Math.max(8, x), y: Math.max(8, y), folderId });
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

  const contextFolder = contextMenu?.folderId
    ? folderState.folderById.get(contextMenu.folderId) ?? null
    : null;

  return (
    <aside
      style={width ? { width: `${width}px` } : undefined}
      className={`flex h-full shrink-0 flex-col bg-white ${width ? "" : "w-64 border-r border-slate-200"}`}
    >
      <SidebarFilters
        query={query}
        onQueryChange={setQuery}
        subjects={subjects}
        selectedSubject={selectedSubject}
        onSubjectChange={setSelectedSubject}
        tags={tags}
        selectedTags={selectedTags}
        onToggleTag={toggleTag}
        onClearTags={() => setSelectedTags([])}
        isFilterActive={isFilterActive}
        filteredCount={filtered.length}
        totalCount={summaries.length}
        onClearFilters={clearFilters}
        onCreateWorksheet={() => void createNewWorksheet()}
        onStartCreateRootFolder={() => folderState.startCreateFolder(null)}
        onImportWorksheet={() => void handleImportWorksheet()}
        importFileInputRef={importFileInputRef}
        onImportFileSelected={(text) => void importWorksheetFromPath(text)}
      />

      <div
        data-drop-target="root"
        className="flex-1 overflow-y-auto p-2"
        onContextMenu={(e) => openContextMenu(e, null)}
      >
        {folderState.creatingFolderParent === null && (
          <InlineFolderCreateInput
            inputRef={folderState.newFolderInputRef}
            value={folderState.newFolderName}
            placeholder="Folder name..."
            onChange={folderState.setNewFolderName}
            onCommit={() => void folderState.commitCreateFolder()}
            onCancel={folderState.cancelCreateFolder}
          />
        )}

        {loadingLibrary && summaries.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-slate-400">
            Loading worksheets...
          </p>
        ) : filtered.length === 0 &&
          folderState.rootFolders.length === 0 &&
          !folderState.isCreatingFolder ? (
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
            {folderState.rootFolders.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1.5">
                  <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                    Folders
                  </span>
                  <button
                    type="button"
                    onClick={folderState.collapseAllFolders}
                    disabled={!folderState.hasExpandedFolders}
                    title="Collapse all folders"
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-500"
                  >
                    <ChevronsDownUp className="h-3 w-3" />
                    Collapse all
                  </button>
                </div>
                {folderState.rootFolders.map((folder) => (
                  <FolderTreeNode
                    key={folder.id}
                    folder={folder}
                    depth={0}
                    activeId={activeId}
                    isFilterActive={isFilterActive}
                    collapsedFolders={folderState.collapsedFolders}
                    worksheetsByFolderMap={folderState.worksheetsByFolder.map}
                    childFoldersByParent={folderState.childFoldersByParent}
                    folderMatchesSearch={folderState.folderMatchesSearch}
                    countSubtreeWorksheets={folderState.countSubtreeWorksheets}
                    draggingItem={draggingItem}
                    dragOverTarget={dragOverTarget}
                    suppressClickRef={suppressClickRef}
                    confirmDeleteId={confirmDeleteId}
                    confirmDeleteFolderId={folderState.confirmDeleteFolderId}
                    renamingFolderId={folderState.renamingFolderId}
                    renameFolderDraft={folderState.renameFolderDraft}
                    renameInputRef={folderState.renameInputRef}
                    creatingFolderParent={folderState.creatingFolderParent}
                    newFolderName={folderState.newFolderName}
                    newFolderInputRef={folderState.newFolderInputRef}
                    onOpenContextMenu={openContextMenu}
                    onBeginDrag={beginPointerDrag}
                    onToggleFolder={folderState.toggleFolder}
                    onRenameDraftChange={folderState.setRenameFolderDraft}
                    onCommitRename={() => void folderState.commitRenameFolder()}
                    onCancelRename={folderState.cancelRenameFolder}
                    onSetConfirmDeleteFolder={folderState.setConfirmDeleteFolderId}
                    onConfirmDeleteFolder={(id) => void deleteExistingFolder(id)}
                    onNewFolderNameChange={folderState.setNewFolderName}
                    onCommitCreateFolder={() => void folderState.commitCreateFolder()}
                    onCancelCreateFolder={folderState.cancelCreateFolder}
                    onSelectWorksheet={(id) => void selectWorksheet(id)}
                    onDuplicateWorksheet={(id) => void duplicateExisting(id)}
                    onSetConfirmDeleteWorksheet={setConfirmDeleteId}
                    onConfirmDeleteWorksheet={(id) => void deleteExisting(id)}
                  />
                ))}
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
                    {folderState.worksheetsByFolder.unfiled.length}
                  </span>
                </div>
              )}

              {folderState.worksheetsByFolder.unfiled.length > 0 ? (
                <ul className="space-y-1">
                  {folderState.worksheetsByFolder.unfiled.map((item) => (
                    <WorksheetListItem
                      key={item.id}
                      item={item}
                      isActive={item.id === activeId}
                      isConfirming={confirmDeleteId === item.id}
                      isDragging={
                        draggingItem?.kind === "worksheet" &&
                        draggingItem.id === item.id
                      }
                      suppressClickRef={suppressClickRef}
                      onBeginDrag={beginPointerDrag}
                      onSelect={(id) => void selectWorksheet(id)}
                      onDuplicate={(id) => void duplicateExisting(id)}
                      onSetConfirmDelete={setConfirmDeleteId}
                      onConfirmDelete={(id) => void deleteExisting(id)}
                    />
                  ))}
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

      <WorkspaceBar onOpenSettings={onOpenSettings} />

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

      {draggingItem && dragPos && (
        <SidebarDragGhost
          draggingItem={draggingItem}
          dragPos={dragPos}
          dragLabel={dragLabel}
        />
      )}

      {contextMenu && (
        <SidebarContextMenu
          contextMenu={contextMenu}
          contextFolder={contextFolder}
          onStartCreateFolder={folderState.startCreateFolder}
          onStartRenameFolder={folderState.startRenameFolder}
          onMoveFolderToRoot={(folderId) => {
            setContextMenu(null);
            void moveExistingFolder(folderId, null);
          }}
          onRequestDeleteFolder={(folderId) => {
            setContextMenu(null);
            folderState.setConfirmDeleteFolderId(folderId);
          }}
        />
      )}
    </aside>
  );
}
