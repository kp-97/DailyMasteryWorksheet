import { useState } from "react";
import { Download, ExternalLink, Sparkles, X } from "lucide-react";
import { isTauriRuntime, type ReleaseInfo } from "../lib/releases";

interface UpdateBannerProps {
  release: ReleaseInfo;
  onDismiss: () => void;
}

export function UpdateBanner({ release, onDismiss }: UpdateBannerProps) {
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleInstall() {
    if (!release.installUpdate) return;
    setInstalling(true);
    setError(null);
    try {
      await release.installUpdate((pct) => setProgress(pct));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to install update.");
      setInstalling(false);
    }
  }

  async function handleOpenRelease() {
    if (isTauriRuntime()) {
      const { openUrl } = await import("@tauri-apps/plugin-opener");
      await openUrl(release.url);
    } else {
      window.open(release.url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-200 bg-sky-50 px-4 py-2.5 text-sm text-sky-950"
    >
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-sky-600" />
        <span>
          <strong>New release available: v{release.version}</strong>
          {error ? (
            <span className="ml-2 text-rose-700">({error})</span>
          ) : installing ? (
            <span className="ml-2 text-sky-700">
              Downloading update{progress !== null ? ` (${progress}%)` : "..."}
            </span>
          ) : (
            <span className="ml-2 text-sky-800">
              A newer version of DailyMasteryWorksheet has been published.
            </span>
          )}
        </span>
      </div>

      <div className="flex items-center gap-2">
        {release.installUpdate && (
          <button
            type="button"
            onClick={handleInstall}
            disabled={installing}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            {installing ? "Installing..." : "Install & Restart"}
          </button>
        )}

        <button
          type="button"
          onClick={handleOpenRelease}
          className="inline-flex items-center gap-1.5 rounded-md border border-sky-300 bg-white px-3 py-1 text-xs font-medium text-sky-900 hover:bg-sky-100"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          View Release
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss update banner"
          className="rounded p-1 text-sky-700 hover:bg-sky-200/70"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
