import { useEffect, useRef, useState } from "react";

interface PaneDividerProps {
  label: string;
  title?: string;
  valueNow: number;
  valueMin: number;
  valueMax: number;
  onDragStart: () => void;
  onDrag: (deltaX: number) => void;
  onDragEnd: () => void;
  onStep: (deltaPx: number) => void;
  onReset: () => void;
}

const KEYBOARD_STEP_PX = 16;
const KEYBOARD_LARGE_STEP_PX = 48;

export function PaneDivider({
  label,
  title,
  valueNow,
  valueMin,
  valueMax,
  onDragStart,
  onDrag,
  onDragEnd,
  onStep,
  onReset,
}: PaneDividerProps) {
  const [isDragging, setIsDragging] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    e.preventDefault();

    const target = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;

    try {
      target.setPointerCapture(pointerId);
    } catch {
      // Ignore if pointer capture is unsupported in synthetic test events.
    }

    onDragStart();
    setIsDragging(true);

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const handlePointerMove = (moveEvent: PointerEvent) => {
      onDrag(moveEvent.clientX - startX);
    };

    const finish = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
      try {
        if (target.hasPointerCapture(pointerId)) {
          target.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore release errors.
      }
      cleanupRef.current = null;
      setIsDragging(false);
      onDragEnd();
    };

    cleanupRef.current = finish;
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? KEYBOARD_LARGE_STEP_PX : KEYBOARD_STEP_PX;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      onStep(-step);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      onStep(step);
    } else if (e.key === "Home") {
      e.preventDefault();
      onReset();
    }
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={Math.round(valueNow)}
      aria-valuemin={Math.round(valueMin)}
      aria-valuemax={Math.round(valueMax)}
      title={title}
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      onKeyDown={handleKeyDown}
      className="group relative z-10 h-full w-px shrink-0 cursor-col-resize select-none bg-slate-200 outline-none"
    >
      {/* Expanded invisible hit target for comfortable dragging */}
      <div
        aria-hidden="true"
        className="absolute inset-y-0 -left-1 -right-1"
      />
      {/* Visual active/hover indicator */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-y-0 -left-px w-[3px] transition-colors ${
          isDragging
            ? "bg-indigo-500"
            : "bg-transparent group-hover:bg-indigo-400/80 group-focus-visible:bg-indigo-500"
        }`}
      />
    </div>
  );
}
