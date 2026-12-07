export const GITHUB_REPO = "kp-97/DailyMasteryWorksheet";
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO}/releases`;

export interface ReleaseInfo {
  version: string;
  url: string;
  notes?: string;
  publishedAt?: string;
  source: "tauri-updater" | "github-api";
  installUpdate?: (onProgress?: (percent: number | null) => void) => Promise<void>;
}

/**
 * Normalizes a semver tag like "v0.2.0" -> [0, 2, 0].
 */
export function parseSemver(raw: string): [number, number, number] | null {
  const cleaned = raw.trim().replace(/^v/i, "").split("-")[0];
  const parts = cleaned.split(".");
  if (parts.length !== 3) return null;
  const nums = parts.map((p) => Number.parseInt(p, 10));
  if (nums.some((n) => Number.isNaN(n) || n < 0)) return null;
  return [nums[0], nums[1], nums[2]];
}

/**
 * Returns true if `candidate` is strictly newer than `current`.
 */
export function isNewerVersion(current: string, candidate: string): boolean {
  const cur = parseSemver(current);
  const next = parseSemver(candidate);
  if (!cur || !next) return false;
  for (let i = 0; i < 3; i += 1) {
    if (next[i] > cur[i]) return true;
    if (next[i] < cur[i]) return false;
  }
  return false;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Checks for a newer release using Tauri's signed updater first (when running
 * inside the desktop app), then falls back to the public GitHub Releases API.
 */
export async function checkForNewRelease(
  currentVersion: string
): Promise<ReleaseInfo | null> {
  if (isTauriRuntime()) {
    try {
      const { check } = await import("@tauri-apps/plugin-updater");
      const { relaunch } = await import("@tauri-apps/plugin-process");
      const update = await check();
      if (update && isNewerVersion(currentVersion, update.version)) {
        return {
          version: update.version,
          url: `${GITHUB_RELEASES_URL}/tag/v${update.version.replace(/^v/i, "")}`,
          notes: update.body ?? undefined,
          publishedAt: update.date ?? undefined,
          source: "tauri-updater",
          installUpdate: async (onProgress) => {
            let total = 0;
            let downloaded = 0;
            await update.downloadAndInstall((event) => {
              if (event.event === "Started") {
                total = event.data.contentLength ?? 0;
                onProgress?.(0);
              } else if (event.event === "Progress") {
                downloaded += event.data.chunkLength;
                if (total > 0) {
                  onProgress?.(Math.min(100, Math.round((downloaded / total) * 100)));
                } else {
                  onProgress?.(null);
                }
              } else if (event.event === "Finished") {
                onProgress?.(100);
              }
            });
            await relaunch();
          },
        };
      }
    } catch {
      // Fall through to GitHub Releases API when offline or before latest.json exists.
    }
  }

  try {
    const response = await fetch(GITHUB_RELEASES_API, {
      headers: { Accept: "application/vnd.github+json" },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      tag_name?: string;
      html_url?: string;
      body?: string;
      published_at?: string;
    };
    if (!data.tag_name) return null;
    if (!isNewerVersion(currentVersion, data.tag_name)) return null;

    return {
      version: data.tag_name.replace(/^v/i, ""),
      url: data.html_url || GITHUB_RELEASES_URL,
      notes: data.body || undefined,
      publishedAt: data.published_at || undefined,
      source: "github-api",
    };
  } catch {
    return null;
  }
}
