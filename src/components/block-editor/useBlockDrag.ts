import { useEffect, useRef, useState } from "react";
import { reorderByInsertionSlot } from "../../lib/mathSnippets";
import type { WorksheetDocument } from "../../types/worksheet";

export function useBlockDrag(
  updateActiveDoc: (updater: (doc: WorksheetDocument) => WorksheetDocument) => void
) {
  const blockListRef = useRef<HTMLDivElement | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [dropSlot, setDropSlot] = useState<number | null>(null);
  const pendingDragRef = useRef<{
    index: number;
    startX: number;
    startY: number;
  } | null>(null);

  const findDropSlotAtPoint = (x: number, y: number): number | null => {
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      const rawIdx = (el as HTMLElement).dataset?.blockIndex;
      if (rawIdx === undefined) continue;
      const idx = Number.parseInt(rawIdx, 10);
      if (Number.isNaN(idx)) continue;
      const rect = el.getBoundingClientRect();
      return y < rect.top + rect.height / 2 ? idx : idx + 1;
    }

    // Fallback when cursor is in the vertical gap between block cards
    const container = blockListRef.current;
    if (!container) return null;
    const containerRect = container.getBoundingClientRect();
    if (
      x < containerRect.left - 40 ||
      x > containerRect.right + 40 ||
      y < containerRect.top - 40 ||
      y > containerRect.bottom + 40
    ) {
      return null;
    }
    const cards = container.querySelectorAll<HTMLElement>("[data-block-index]");
    for (const card of cards) {
      const idx = Number.parseInt(card.dataset.blockIndex ?? "", 10);
      if (Number.isNaN(idx)) continue;
      const rect = card.getBoundingClientRect();
      if (y < rect.top + rect.height / 2) {
        return idx;
      }
    }
    return cards.length > 0 ? cards.length : null;
  };

  useEffect(() => {
    const cancelDrag = () => {
      pendingDragRef.current = null;
      setDraggingIndex(null);
      setDragPos(null);
      setDropSlot(null);
    };

    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (pending && draggingIndex === null) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) >= 4) {
          setDraggingIndex(pending.index);
          setDragPos({ x: e.clientX, y: e.clientY });
          setDropSlot(findDropSlotAtPoint(e.clientX, e.clientY));
        }
        return;
      }

      if (draggingIndex !== null) {
        setDragPos({ x: e.clientX, y: e.clientY });
        setDropSlot(findDropSlotAtPoint(e.clientX, e.clientY));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const activeIndex = draggingIndex;
      pendingDragRef.current = null;
      if (activeIndex === null) return;

      const finalSlot = findDropSlotAtPoint(e.clientX, e.clientY) ?? dropSlot;
      setDraggingIndex(null);
      setDragPos(null);
      setDropSlot(null);

      if (finalSlot !== null) {
        updateActiveDoc((doc) => {
          const reordered = reorderByInsertionSlot(
            doc.blocks,
            activeIndex,
            finalSlot
          );
          if (!reordered) return doc;
          return { ...doc, blocks: reordered };
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (draggingIndex !== null || pendingDragRef.current)) {
        cancelDrag();
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", cancelDrag);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", cancelDrag);
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  function beginBlockDrag(e: React.PointerEvent, index: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    pendingDragRef.current = {
      index,
      startX: e.clientX,
      startY: e.clientY,
    };
  }

  return {
    blockListRef,
    draggingIndex,
    dragPos,
    dropSlot,
    beginBlockDrag,
  };
}
