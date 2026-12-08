import { useEffect, useRef, useState } from "react";
import type { Folder, WorksheetSummary } from "../../types/worksheet";

export type DragItem =
  | { kind: "worksheet"; id: string }
  | { kind: "folder"; id: string };

interface UseSidebarDragOptions {
  summaries: WorksheetSummary[];
  folderById: Map<string, Folder>;
  isDescendantFolder: (ancestorId: string, candidateId: string | null) => boolean;
  expandFolder: (folderId: string) => void;
  moveWorksheet: (id: string, targetFolderId: string | null) => Promise<void>;
  moveExistingFolder: (id: string, targetFolderId: string | null) => Promise<void>;
}

export function useSidebarDrag({
  summaries,
  folderById,
  isDescendantFolder,
  expandFolder,
  moveWorksheet,
  moveExistingFolder,
}: UseSidebarDragOptions) {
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

  const executeDrop = (item: DragItem, targetFolderId: string | null) => {
    if (item.kind === "worksheet") {
      const current = summaries.find((s) => s.id === item.id);
      const currentFolder = current?.folder_id ?? null;
      if (currentFolder === targetFolderId) return;
      if (targetFolderId) {
        expandFolder(targetFolderId);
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
        expandFolder(targetFolderId);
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

  return {
    draggingItem,
    dragPos,
    dragLabel,
    dragOverTarget,
    suppressClickRef,
    beginPointerDrag,
  };
}
