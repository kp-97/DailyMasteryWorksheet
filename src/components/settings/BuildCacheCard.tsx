import { useState } from "react";
import { AlertTriangle, CheckCircle2, HardDrive, Trash2 } from "lucide-react";
import { clearBuildCacheCmd } from "../../lib/api";
import type { EngineStatus } from "../../types/worksheet";

export function BuildCacheCard({ status }: { status: EngineStatus | null }) {
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheMessage, setCacheMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  async function handleClearCache() {
    setClearingCache(true);
    setCacheMessage(null);
    try {
      const clearedCount = await clearBuildCacheCmd();
      setCacheMessage({
        kind: "success",
        text:
          clearedCount === 1
            ? "Cleared 1 cached build."
            : `Cleared ${clearedCount} cached builds.`,
      });
    } catch (err) {
      setCacheMessage({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Failed to clear build cache.",
      });
    } finally {
      setClearingCache(false);
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900">
              Build &amp; Engine Cache
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Compiled PDFs are cached by content hash to speed up previews.
              Clearing the build cache forces fresh recompilation without
              deleting Tectonic package bundles.
            </p>
            {status && (
              <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                <div className="break-all">
                  <span className="font-medium text-slate-700">Builds: </span>
                  <span className="font-mono">{status.builds_dir}</span>
                </div>
                <div className="break-all">
                  <span className="font-medium text-slate-700">
                    Tectonic cache:{" "}
                  </span>
                  <span className="font-mono">{status.tectonic_cache_dir}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          disabled={clearingCache}
          onClick={() => void handleClearCache()}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {clearingCache ? "Clearing..." : "Clear Build Cache"}
        </button>
      </div>

      {cacheMessage && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-md px-3 py-2 text-xs ${
            cacheMessage.kind === "success"
              ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
              : "bg-rose-50 text-rose-800 ring-1 ring-rose-200"
          }`}
        >
          {cacheMessage.kind === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{cacheMessage.text}</span>
        </div>
      )}
    </div>
  );
}
