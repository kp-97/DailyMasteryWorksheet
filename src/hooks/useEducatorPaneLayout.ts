import { useCallback, useEffect, useRef, useState } from "react";
import {
  clampPaneWidths,
  DEFAULT_SIDEBAR_WIDTH,
  getDefaultPaneWidths,
  getMaxPreviewWidth,
  getMaxSidebarWidth,
  loadPaneWidths,
  MIN_PREVIEW_WIDTH,
  MIN_SIDEBAR_WIDTH,
  resizePreviewWidth,
  resizeSidebarWidth,
  savePaneWidths,
  type PaneWidths,
} from "../lib/paneLayout";

export function useEducatorPaneLayout() {
  const containerRef = useRef<HTMLElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const hasPersistedRef = useRef(false);

  const [widths, setWidths] = useState<PaneWidths>(() => {
    const saved = loadPaneWidths();
    if (saved) {
      hasPersistedRef.current = true;
      return saved;
    }
    return getDefaultPaneWidths();
  });

  const widthsRef = useRef(widths);
  widthsRef.current = widths;

  const containerWidthRef = useRef(containerWidth);
  containerWidthRef.current = containerWidth;

  const dragStartWidthRef = useRef(0);
  const initializedFromMeasureRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = (measuredWidth: number) => {
      if (measuredWidth <= 0) return;
      setContainerWidth(measuredWidth);
      containerWidthRef.current = measuredWidth;

      setWidths((prev) => {
        if (!initializedFromMeasureRef.current && !hasPersistedRef.current) {
          initializedFromMeasureRef.current = true;
          return getDefaultPaneWidths(measuredWidth);
        }
        initializedFromMeasureRef.current = true;
        return clampPaneWidths(prev, measuredWidth);
      });
    };

    updateWidth(el.getBoundingClientRect().width);

    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateWidth(entry.contentRect.width);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const persistWidths = useCallback((next: PaneWidths) => {
    hasPersistedRef.current = true;
    savePaneWidths(next);
  }, []);

  const beginSidebarResize = useCallback(() => {
    dragStartWidthRef.current = widthsRef.current.sidebarWidth;
  }, []);

  const dragSidebarResize = useCallback((deltaX: number) => {
    setWidths((prev) =>
      resizeSidebarWidth(
        prev,
        dragStartWidthRef.current + deltaX,
        containerWidthRef.current
      )
    );
  }, []);

  const beginPreviewResize = useCallback(() => {
    dragStartWidthRef.current = widthsRef.current.previewWidth;
  }, []);

  const dragPreviewResize = useCallback((deltaX: number) => {
    setWidths((prev) =>
      resizePreviewWidth(
        prev,
        dragStartWidthRef.current - deltaX,
        containerWidthRef.current
      )
    );
  }, []);

  const endResize = useCallback(() => {
    persistWidths(widthsRef.current);
  }, [persistWidths]);

  const stepSidebarWidth = useCallback(
    (deltaPx: number) => {
      setWidths((prev) => {
        const next = resizeSidebarWidth(
          prev,
          prev.sidebarWidth + deltaPx,
          containerWidthRef.current
        );
        persistWidths(next);
        return next;
      });
    },
    [persistWidths]
  );

  const stepPreviewWidth = useCallback(
    (deltaPx: number) => {
      setWidths((prev) => {
        const next = resizePreviewWidth(
          prev,
          prev.previewWidth - deltaPx,
          containerWidthRef.current
        );
        persistWidths(next);
        return next;
      });
    },
    [persistWidths]
  );

  const resetSidebarWidth = useCallback(() => {
    setWidths((prev) => {
      const next = resizeSidebarWidth(
        prev,
        DEFAULT_SIDEBAR_WIDTH,
        containerWidthRef.current
      );
      persistWidths(next);
      return next;
    });
  }, [persistWidths]);

  const resetPreviewWidth = useCallback(() => {
    setWidths((prev) => {
      const defaults = getDefaultPaneWidths(containerWidthRef.current);
      const next = resizePreviewWidth(
        prev,
        defaults.previewWidth,
        containerWidthRef.current
      );
      persistWidths(next);
      return next;
    });
  }, [persistWidths]);

  return {
    containerRef,
    sidebarWidth: widths.sidebarWidth,
    previewWidth: widths.previewWidth,
    minSidebarWidth: MIN_SIDEBAR_WIDTH,
    maxSidebarWidth: getMaxSidebarWidth(widths.previewWidth, containerWidth),
    minPreviewWidth: MIN_PREVIEW_WIDTH,
    maxPreviewWidth: getMaxPreviewWidth(widths.sidebarWidth, containerWidth),
    beginSidebarResize,
    dragSidebarResize,
    beginPreviewResize,
    dragPreviewResize,
    endResize,
    stepSidebarWidth,
    stepPreviewWidth,
    resetSidebarWidth,
    resetPreviewWidth,
  };
}
