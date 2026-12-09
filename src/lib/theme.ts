export type UiTheme = "light" | "dark";

export interface ThemeStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const THEME_STORAGE_KEY = "dmw.uiTheme.v1";

export function loadStoredTheme(
  storage: ThemeStorageLike | null = typeof window !== "undefined"
    ? window.localStorage
    : null
): UiTheme | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(THEME_STORAGE_KEY);
    return raw === "dark" || raw === "light" ? raw : null;
  } catch {
    return null;
  }
}

export function detectSystemPrefersDark(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveInitialTheme(
  storage?: ThemeStorageLike | null,
  prefersDark?: boolean
): UiTheme {
  const stored = loadStoredTheme(storage);
  if (stored) return stored;
  const systemDark = prefersDark ?? detectSystemPrefersDark();
  return systemDark ? "dark" : "light";
}

export function saveTheme(
  theme: UiTheme,
  storage: ThemeStorageLike | null = typeof window !== "undefined"
    ? window.localStorage
    : null
): void {
  if (!storage) return;
  try {
    storage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}

export function toggleTheme(theme: UiTheme): UiTheme {
  return theme === "dark" ? "light" : "dark";
}

export function applyThemeToDocument(theme: UiTheme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}
