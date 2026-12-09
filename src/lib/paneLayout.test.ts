import { describe, expect, it } from "vitest";
import {
  clampPaneWidths,
  DEFAULT_PREVIEW_MAX_WIDTH,
  DEFAULT_PREVIEW_WIDTH,
  DEFAULT_SIDEBAR_WIDTH,
  getDefaultPaneWidths,
  getMaxPreviewWidth,
  getMaxSidebarWidth,
  loadPaneWidths,
  MAX_SIDEBAR_WIDTH,
  MIN_EDITOR_WIDTH,
  MIN_PREVIEW_WIDTH,
  MIN_SIDEBAR_WIDTH,
  PANE_LAYOUT_STORAGE_KEY,
  resizePreviewWidth,
  resizeSidebarWidth,
  savePaneWidths,
  TOTAL_DIVIDER_WIDTH,
  type StorageLike,
} from "./paneLayout";

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
}

describe("paneLayout", () => {
  it("computes sensible default widths with and without container width", () => {
    expect(getDefaultPaneWidths()).toEqual({
      sidebarWidth: DEFAULT_SIDEBAR_WIDTH,
      previewWidth: DEFAULT_PREVIEW_WIDTH,
    });

    const wide = getDefaultPaneWidths(1800);
    expect(wide.sidebarWidth).toBe(DEFAULT_SIDEBAR_WIDTH);
    expect(wide.previewWidth).toBe(DEFAULT_PREVIEW_MAX_WIDTH);

    const medium = getDefaultPaneWidths(1200);
    expect(medium.sidebarWidth).toBe(DEFAULT_SIDEBAR_WIDTH);
    expect(medium.previewWidth).toBe(Math.round(1200 * 0.44));
  });

  it("clamps sidebar resize within min, max, and remaining editor space", () => {
    const start = { sidebarWidth: 256, previewWidth: 500 };

    // Below min
    expect(resizeSidebarWidth(start, 100, 1400).sidebarWidth).toBe(
      MIN_SIDEBAR_WIDTH
    );

    // Above MAX_SIDEBAR_WIDTH when plenty of space
    expect(resizeSidebarWidth(start, 700, 1600).sidebarWidth).toBe(
      MAX_SIDEBAR_WIDTH
    );

    // Bounded by remaining editor minimum width
    const tightContainer = 1000;
    const expectedMax =
      tightContainer - TOTAL_DIVIDER_WIDTH - start.previewWidth - MIN_EDITOR_WIDTH;
    expect(
      resizeSidebarWidth(start, 450, tightContainer).sidebarWidth
    ).toBe(expectedMax);
  });

  it("clamps preview resize within min and remaining editor space", () => {
    const start = { sidebarWidth: 260, previewWidth: 500 };

    // Below min
    expect(resizePreviewWidth(start, 120, 1400).previewWidth).toBe(
      MIN_PREVIEW_WIDTH
    );

    // Can grow past 680px on wide screens as long as editor keeps MIN_EDITOR_WIDTH
    const wideContainer = 1800;
    const expectedMax = getMaxPreviewWidth(start.sidebarWidth, wideContainer);
    expect(expectedMax).toBe(
      wideContainer - TOTAL_DIVIDER_WIDTH - start.sidebarWidth - MIN_EDITOR_WIDTH
    );
    expect(resizePreviewWidth(start, 900, wideContainer).previewWidth).toBe(900);
    expect(resizePreviewWidth(start, 1500, wideContainer).previewWidth).toBe(
      expectedMax
    );
  });

  it("shrinks preview then sidebar when window shrinks", () => {
    const wide = { sidebarWidth: 400, previewWidth: 700 };

    // Container 1200 -> maxSideTotal = 1200 - 2 - 300 = 898
    // Excess = 1100 - 898 = 202, absorbed completely by preview (700 -> 498)
    const medium = clampPaneWidths(wide, 1200);
    expect(medium).toEqual({ sidebarWidth: 400, previewWidth: 498 });

    // Container 850 -> maxSideTotal = 850 - 2 - 300 = 548
    // Preview shrinks 700 -> 300 (400px absorbed), remaining 152px absorbed by sidebar (400 -> 248)
    const narrow = clampPaneWidths(wide, 850);
    expect(narrow).toEqual({ sidebarWidth: 248, previewWidth: MIN_PREVIEW_WIDTH });
    expect(getMaxSidebarWidth(narrow.previewWidth, 850)).toBe(248);
  });

  it("persists and reloads valid pane widths and ignores invalid storage", () => {
    const storage = createMemoryStorage();
    expect(loadPaneWidths(storage)).toBeNull();

    savePaneWidths({ sidebarWidth: 310.4, previewWidth: 615.7 }, storage);
    expect(loadPaneWidths(storage)).toEqual({
      sidebarWidth: 310,
      previewWidth: 616,
    });

    storage.setItem(PANE_LAYOUT_STORAGE_KEY, "not-json");
    expect(loadPaneWidths(storage)).toBeNull();

    storage.setItem(
      PANE_LAYOUT_STORAGE_KEY,
      JSON.stringify({ sidebarWidth: -10, previewWidth: 500 })
    );
    expect(loadPaneWidths(storage)).toBeNull();
  });
});
