import {
  CornerLeftUp,
  FileText,
  Folder as FolderIcon,
  FolderPlus,
  Pencil,
  Trash2,
} from "lucide-react";
import type { Folder } from "../../types/worksheet";
import type { DragItem } from "./useSidebarDrag";

export interface ContextMenuState {
  x: number;
  y: number;
  folderId: string | null;
}

export function SidebarDragGhost({
  draggingItem,
  dragPos,
  dragLabel,
}: {
  draggingItem: DragItem;
  dragPos: { x: number; y: number };
  dragLabel: string;
}) {
  return (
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
  );
}

export function SidebarContextMenu({
  contextMenu,
  contextFolder,
  onStartCreateFolder,
  onStartRenameFolder,
  onMoveFolderToRoot,
  onRequestDeleteFolder,
}: {
  contextMenu: ContextMenuState;
  contextFolder: Folder | null;
  onStartCreateFolder: (parentId: string | null) => void;
  onStartRenameFolder: (folder: Folder) => void;
  onMoveFolderToRoot: (folderId: string) => void;
  onRequestDeleteFolder: (folderId: string) => void;
}) {
  return (
    <div
      role="menu"
      style={{ left: contextMenu.x, top: contextMenu.y }}
      onClick={(e) => e.stopPropagation()}
      className="fixed z-50 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
    >
      <button
        type="button"
        role="menuitem"
        onClick={() => onStartCreateFolder(contextFolder ? contextFolder.id : null)}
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
            onClick={() => onStartRenameFolder(contextFolder)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
          >
            <Pencil className="h-3.5 w-3.5 text-slate-500" />
            Rename Folder
          </button>
          {contextFolder.parent_id && (
            <button
              type="button"
              role="menuitem"
              onClick={() => onMoveFolderToRoot(contextFolder.id)}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
            >
              <CornerLeftUp className="h-3.5 w-3.5 text-slate-500" />
              Move to Root
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            onClick={() => onRequestDeleteFolder(contextFolder.id)}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-rose-600 hover:bg-rose-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Folder
          </button>
        </>
      )}
    </div>
  );
}
