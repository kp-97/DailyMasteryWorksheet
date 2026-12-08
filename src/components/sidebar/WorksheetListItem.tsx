import { Copy, GripVertical, Layers, Trash2 } from "lucide-react";
import type { WorksheetSummary } from "../../types/worksheet";
import type { DragItem } from "./useSidebarDrag";

export interface WorksheetListItemProps {
  item: WorksheetSummary;
  isActive: boolean;
  isConfirming: boolean;
  isDragging: boolean;
  suppressClickRef: React.RefObject<boolean>;
  onBeginDrag: (e: React.PointerEvent, item: DragItem, label: string) => void;
  onSelect: (id: string) => void;
  onDuplicate: (id: string) => void;
  onSetConfirmDelete: (id: string | null) => void;
  onConfirmDelete: (id: string) => void;
}

export function WorksheetListItem({
  item,
  isActive,
  isConfirming,
  isDragging,
  suppressClickRef,
  onBeginDrag,
  onSelect,
  onDuplicate,
  onSetConfirmDelete,
  onConfirmDelete,
}: WorksheetListItemProps) {
  return (
    <li
      onPointerDown={(e) =>
        onBeginDrag(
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
            onSelect(item.id);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelect(item.id);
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
            onClick={() => onDuplicate(item.id)}
            className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-800"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title="Delete worksheet"
            onClick={() => onSetConfirmDelete(isConfirming ? null : item.id)}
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
              onClick={() => onSetConfirmDelete(null)}
              className="rounded px-1.5 py-0.5 text-slate-600 hover:bg-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSetConfirmDelete(null);
                onConfirmDelete(item.id);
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
}
