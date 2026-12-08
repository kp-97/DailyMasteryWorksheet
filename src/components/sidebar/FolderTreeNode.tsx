import {
  ChevronDown,
  ChevronRight,
  Folder as FolderIcon,
  FolderOpen,
} from "lucide-react";
import type { Folder, WorksheetSummary } from "../../types/worksheet";
import type { DragItem } from "./useSidebarDrag";
import { WorksheetListItem } from "./WorksheetListItem";

export interface InlineFolderCreateInputProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  placeholder: string;
  onChange: (next: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}

export function InlineFolderCreateInput({
  inputRef,
  value,
  placeholder,
  onChange,
  onCommit,
  onCancel,
}: InlineFolderCreateInputProps) {
  return (
    <div className="mb-1.5 flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50/50 px-2 py-1.5">
      <FolderIcon className="h-3.5 w-3.5 shrink-0 text-blue-600" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onCommit();
          } else if (e.key === "Escape") {
            onCancel();
          }
        }}
        onBlur={onCommit}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
      />
    </div>
  );
}

export interface FolderTreeNodeProps {
  folder: Folder;
  depth: number;
  activeId: string | null;
  isFilterActive: boolean;
  collapsedFolders: Record<string, boolean>;
  worksheetsByFolderMap: Map<string, WorksheetSummary[]>;
  childFoldersByParent: Map<string | null, Folder[]>;
  folderMatchesSearch: (folderId: string) => boolean;
  countSubtreeWorksheets: (folderId: string) => number;
  draggingItem: DragItem | null;
  dragOverTarget: string | null;
  suppressClickRef: React.RefObject<boolean>;
  confirmDeleteId: string | null;
  confirmDeleteFolderId: string | null;
  renamingFolderId: string | null;
  renameFolderDraft: string;
  renameInputRef: React.RefObject<HTMLInputElement | null>;
  creatingFolderParent: string | null | undefined;
  newFolderName: string;
  newFolderInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenContextMenu: (e: React.MouseEvent, folderId: string | null) => void;
  onBeginDrag: (e: React.PointerEvent, item: DragItem, label: string) => void;
  onToggleFolder: (folderId: string) => void;
  onRenameDraftChange: (next: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
  onSetConfirmDeleteFolder: (id: string | null) => void;
  onConfirmDeleteFolder: (id: string) => void;
  onNewFolderNameChange: (next: string) => void;
  onCommitCreateFolder: () => void;
  onCancelCreateFolder: () => void;
  onSelectWorksheet: (id: string) => void;
  onDuplicateWorksheet: (id: string) => void;
  onSetConfirmDeleteWorksheet: (id: string | null) => void;
  onConfirmDeleteWorksheet: (id: string) => void;
}

export function FolderTreeNode(props: FolderTreeNodeProps) {
  const {
    folder,
    depth,
    activeId,
    isFilterActive,
    collapsedFolders,
    worksheetsByFolderMap,
    childFoldersByParent,
    folderMatchesSearch,
    countSubtreeWorksheets,
    draggingItem,
    dragOverTarget,
    suppressClickRef,
    confirmDeleteId,
    confirmDeleteFolderId,
    renamingFolderId,
    renameFolderDraft,
    renameInputRef,
    creatingFolderParent,
    newFolderName,
    newFolderInputRef,
    onOpenContextMenu,
    onBeginDrag,
    onToggleFolder,
    onRenameDraftChange,
    onCommitRename,
    onCancelRename,
    onSetConfirmDeleteFolder,
    onConfirmDeleteFolder,
    onNewFolderNameChange,
    onCommitCreateFolder,
    onCancelCreateFolder,
    onSelectWorksheet,
    onDuplicateWorksheet,
    onSetConfirmDeleteWorksheet,
    onConfirmDeleteWorksheet,
  } = props;

  if (!folderMatchesSearch(folder.id)) return null;

  const items = worksheetsByFolderMap.get(folder.id) ?? [];
  const subfolders = (childFoldersByParent.get(folder.id) ?? []).filter((c) =>
    folderMatchesSearch(c.id)
  );
  const totalCount = countSubtreeWorksheets(folder.id);
  const isCollapsed = isFilterActive
    ? false
    : Boolean(collapsedFolders[folder.id]);
  const isDropTarget = dragOverTarget === folder.id;
  const isDraggingThis =
    draggingItem?.kind === "folder" && draggingItem.id === folder.id;
  const isRenaming = renamingFolderId === folder.id;
  const isConfirmingDelete = confirmDeleteFolderId === folder.id;
  const isCreatingChild = creatingFolderParent === folder.id;

  return (
    <div
      data-drop-target={folder.id}
      onContextMenu={(e) => onOpenContextMenu(e, folder.id)}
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
          onBeginDrag(e, { kind: "folder", id: folder.id }, folder.name);
        }}
        className="group flex cursor-grab items-center gap-1 px-2 py-1.5 active:cursor-grabbing"
      >
        <button
          type="button"
          onClick={() => onToggleFolder(folder.id)}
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
            onChange={(e) => onRenameDraftChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onCommitRename();
              } else if (e.key === "Escape") {
                onCancelRename();
              }
            }}
            onBlur={onCommitRename}
            className="min-w-0 flex-1 rounded bg-white px-1 py-0.5 text-xs font-semibold text-slate-900 ring-1 ring-blue-400 focus:outline-none"
          />
        ) : (
          <div
            role="button"
            tabIndex={0}
            onClick={() => {
              if (suppressClickRef.current) return;
              onToggleFolder(folder.id);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onToggleFolder(folder.id);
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
              onClick={() => onSetConfirmDeleteFolder(null)}
              className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSetConfirmDeleteFolder(null);
                onConfirmDeleteFolder(folder.id);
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
          {isCreatingChild && (
            <InlineFolderCreateInput
              inputRef={newFolderInputRef}
              value={newFolderName}
              placeholder="Subfolder name..."
              onChange={onNewFolderNameChange}
              onCommit={onCommitCreateFolder}
              onCancel={onCancelCreateFolder}
            />
          )}

          {subfolders.length > 0 && (
            <div className="space-y-1.5">
              {subfolders.map((child) => (
                <FolderTreeNode
                  key={child.id}
                  {...props}
                  folder={child}
                  depth={depth + 1}
                />
              ))}
            </div>
          )}

          {items.length > 0 ? (
            <ul className="space-y-1">
              {items.map((item) => (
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
                  onBeginDrag={onBeginDrag}
                  onSelect={onSelectWorksheet}
                  onDuplicate={onDuplicateWorksheet}
                  onSetConfirmDelete={onSetConfirmDeleteWorksheet}
                  onConfirmDelete={onConfirmDeleteWorksheet}
                />
              ))}
            </ul>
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
}
