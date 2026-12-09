export interface PaneWidths {
  sidebarWidth: number;
  previewWidth: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const PANE_LAYOUT_STORAGE_KEY = "dmw.educatorPaneWidths.v1";

export const DEFAULT_SIDEBAR_WIDTH = 256;
export const DEFAULT_PREVIEW_WIDTH = 520;
export const DEFAULT_PREVIEW_RATIO = 0.44;
export const DEFAULT_PREVIEW_MAX_WIDTH = 680;

export const MIN_SIDEBAR_WIDTH = 180;
export const MAX_SIDEBAR_WIDTH = 480;
export const MIN_EDITOR_WIDTH = 300;
export const MIN_PREVIEW_WIDTH = 300;
export const TOTAL_DIVIDER_WIDTH = 2;

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function getDefaultPaneWidths(containerWidth?: number): PaneWidths {
  const previewWidth =
    containerWidth && containerWidth > 0
      ? clamp(
          Math.round(containerWidth * DEFAULT_PREVIEW_RATIO),
          MIN_PREVIEW_WIDTH,
          DEFAULT_PREVIEW_MAX_WIDTH
        )
      : DEFAULT_PREVIEW_WIDTH;

  const base: PaneWidths = {
    sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
    previewWidth,
  };

  return containerWidth && containerWidth > 0
    ? clampPaneWidths(base, containerWidth)
    : base;
}

export function getMaxSidebarWidth(
  previewWidth: number,
  containerWidth: number
): number {
  if (containerWidth <= 0) return MAX_SIDEBAR_WIDTH;
  const available =
    containerWidth - TOTAL_DIVIDER_WIDTH - previewWidth - MIN_EDITOR_WIDTH;
  return clamp(Math.floor(available), MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH);
}

export function getMaxPreviewWidth(
  sidebarWidth: number,
  containerWidth: number
): number {
  if (containerWidth <= 0) return DEFAULT_PREVIEW_MAX_WIDTH;
  const available =
    containerWidth - TOTAL_DIVIDER_WIDTH - sidebarWidth - MIN_EDITOR_WIDTH;
  return Math.max(MIN_PREVIEW_WIDTH, Math.floor(available));
}

export function clampPaneWidths(
  widths: PaneWidths,
  containerWidth: number
): PaneWidths {
  let sidebarWidth = clamp(
    Math.round(widths.sidebarWidth),
    MIN_SIDEBAR_WIDTH,
    MAX_SIDEBAR_WIDTH
  );
  let previewWidth = Math.max(
    MIN_PREVIEW_WIDTH,
    Math.round(widths.previewWidth)
  );

  if (containerWidth <= 0) {
    return { sidebarWidth, previewWidth };
  }

  const maxSideTotal = Math.max(
    0,
    Math.floor(containerWidth - TOTAL_DIVIDER_WIDTH - MIN_EDITOR_WIDTH)
  );

  if (sidebarWidth + previewWidth > maxSideTotal) {
    // Prefer shrinking preview first, then sidebar, while respecting minimums
    const excess = sidebarWidth + previewWidth - maxSideTotal;
    const previewShrink = Math.min(excess, previewWidth - MIN_PREVIEW_WIDTH);
    previewWidth -= previewShrink;

    const remainingExcess = excess - previewShrink;
    if (remainingExcess > 0) {
      const sidebarShrink = Math.min(
        remainingExcess,
        sidebarWidth - MIN_SIDEBAR_WIDTH
      );
      sidebarWidth -= sidebarShrink;
    }
  }

  return { sidebarWidth, previewWidth };
}

export function resizeSidebarWidth(
  widths: PaneWidths,
  targetSidebarWidth: number,
  containerWidth: number
): PaneWidths {
  const maxSidebar = getMaxSidebarWidth(widths.previewWidth, containerWidth);
  return {
    sidebarWidth: clamp(
      Math.round(targetSidebarWidth),
      MIN_SIDEBAR_WIDTH,
      maxSidebar
    ),
    previewWidth: widths.previewWidth,
  };
}

export function resizePreviewWidth(
  widths: PaneWidths,
  targetPreviewWidth: number,
  containerWidth: number
): PaneWidths {
  const maxPreview = getMaxPreviewWidth(widths.sidebarWidth, containerWidth);
  return {
    sidebarWidth: widths.sidebarWidth,
    previewWidth: clamp(
      Math.round(targetPreviewWidth),
      MIN_PREVIEW_WIDTH,
      maxPreview
    ),
  };
}

export function loadPaneWidths(
  storage: StorageLike | null = typeof window !== "undefined"
    ? window.localStorage
    : null
): PaneWidths | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(PANE_LAYOUT_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const candidate = parsed as Record<string, unknown>;
    if (
      !isFinitePositive(candidate.sidebarWidth) ||
      !isFinitePositive(candidate.previewWidth)
    ) {
      return null;
    }
    return {
      sidebarWidth: Math.round(candidate.sidebarWidth),
      previewWidth: Math.round(candidate.previewWidth),
    };
  } catch {
    return null;
  }
}

export function savePaneWidths(
  widths: PaneWidths,
  storage: StorageLike | null = typeof window !== "undefined"
    ? window.localStorage
    : null
): void {
  if (!storage) return;
  try {
    storage.setItem(
      PANE_LAYOUT_STORAGE_KEY,
      JSON.stringify({
        sidebarWidth: Math.round(widths.sidebarWidth),
        previewWidth: Math.round(widths.previewWidth),
      })
    );
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}
