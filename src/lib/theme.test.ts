import { describe, expect, it } from "vitest";
import {
  loadStoredTheme,
  resolveInitialTheme,
  saveTheme,
  THEME_STORAGE_KEY,
  toggleTheme,
  type ThemeStorageLike,
} from "./theme";

function createMemoryStorage(): ThemeStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe("theme", () => {
  it("falls back to OS preference when storage is empty or invalid", () => {
    const storage = createMemoryStorage();
    expect(resolveInitialTheme(storage, false)).toBe("light");
    expect(resolveInitialTheme(storage, true)).toBe("dark");

    storage.setItem(THEME_STORAGE_KEY, "sepia");
    expect(loadStoredTheme(storage)).toBeNull();
    expect(resolveInitialTheme(storage, true)).toBe("dark");
  });

  it("persists and restores explicit light/dark selections over OS preference", () => {
    const storage = createMemoryStorage();
    saveTheme("dark", storage);
    expect(resolveInitialTheme(storage, false)).toBe("dark");

    saveTheme("light", storage);
    expect(resolveInitialTheme(storage, true)).toBe("light");
  });

  it("toggles cleanly between light and dark", () => {
    expect(toggleTheme("light")).toBe("dark");
    expect(toggleTheme("dark")).toBe("light");
  });
});
