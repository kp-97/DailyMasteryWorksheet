import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Flame,
  FolderOpen,
  HardDrive,
  RefreshCw,
  Settings,
  Trash2,
  X,
} from "lucide-react";
import {
  clearBuildCacheCmd,
  getAppSettings,
  getEngineStatus,
  saveAppSettings,
} from "../lib/api";
import { isTauriRuntime } from "../lib/releases";
import { useWorksheetStore } from "../store/useWorksheetStore";
import type { EnginePreference, EngineStatus } from "../types/worksheet";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const ENGINE_OPTIONS: Array<{
  value: EnginePreference;
  label: string;
  description: string;
}> = [
  {
    value: "auto",
    label: "Auto (Tectonic → XeLaTeX → LuaLaTeX)",
    description:
      "Automatically picks bundled or system Tectonic first, falling back to system XeLaTeX or LuaLaTeX.",
  },
  {
    value: "tectonic",
    label: "Tectonic",
    description: "Use only Tectonic (bundled sidecar, DMW_TECTONIC_PATH, or PATH).",
  },
  {
    value: "xelatex",
    label: "XeLaTeX",
    description: "Use a local TeX Live / MiKTeX xelatex installation.",
  },
  {
    value: "lualatex",
    label: "LuaLaTeX",
    description: "Use a local TeX Live / MiKTeX lualatex installation.",
  },
];

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const storeEngineStatus = useWorksheetStore((s) => s.engineStatus);
  const setEngineStatus = useWorksheetStore((s) => s.setEngineStatus);
  const activeDoc = useWorksheetStore((s) => s.activeDoc);
  const recompileNow = useWorksheetStore((s) => s.recompileNow);

  const [enginePreference, setEnginePreference] =
    useState<EnginePreference>("auto");
  const [customEnginePath, setCustomEnginePath] = useState("");
  const [mcpEnabled, setMcpEnabled] = useState<boolean>(true);
  const [status, setStatus] = useState<EngineStatus | null>(storeEngineStatus);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{
    kind: "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [cacheMessage, setCacheMessage] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setSaveMessage(null);
    setCacheMessage(null);
    void (async () => {
      try {
        const [settings, detected] = await Promise.all([
          getAppSettings(),
          getEngineStatus(),
        ]);
        if (cancelled) return;
        setEnginePreference(settings.engine_preference);
        setCustomEnginePath(settings.custom_engine_path ?? "");
        setMcpEnabled(settings.mcp_enabled ?? true);
        setStatus(detected);
        setEngineStatus(detected);
      } catch (err) {
        if (!cancelled) {
          setSaveMessage({
            kind: "error",
            text:
              err instanceof Error
                ? err.message
                : "Failed to load engine settings.",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, setEngineStatus]);

  if (!open) return null;

  async function handleBrowse() {
    if (!isTauriRuntime()) {
      setSaveMessage({
        kind: "warning",
        text: "Native file browser requires the desktop app runtime (Tauri).",
      });
      return;
    }
    try {
      const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
      const selected = await openDialog({
        multiple: false,
        title: "Select LaTeX Engine Binary",
      });
      if (typeof selected === "string" && selected.trim().length > 0) {
        setCustomEnginePath(selected);
        setSaveMessage(null);
      }
    } catch (err) {
      setSaveMessage({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to open file picker dialog.",
      });
    }
  }

  async function handleSaveAndTest() {
    setSaving(true);
    setSaveMessage(null);
    try {
      const trimmedPath = customEnginePath.trim();
      const updatedStatus = await saveAppSettings({
        engine_preference: enginePreference,
        custom_engine_path: trimmedPath.length > 0 ? trimmedPath : null,
        mcp_enabled: mcpEnabled,
      });
      setStatus(updatedStatus);
      setEngineStatus(updatedStatus);

      if (updatedStatus.available) {
        setSaveMessage({
          kind: "success",
          text: `Saved settings. Active engine: ${updatedStatus.engine_name ?? "unknown"}.`,
        });
      } else {
        setSaveMessage({
          kind: "warning",
          text: "Settings saved, but no matching LaTeX engine binary was detected.",
        });
      }

      if (activeDoc) {
        void recompileNow();
      }
    } catch (err) {
      setSaveMessage({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to save settings.",
      });
    } finally {
      setSaving(false);
    }
  }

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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              LaTeX Engine &amp; Cache Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
          {/* Engine Preference */}
          <div>
            <label
              htmlFor="dmw-engine-preference"
              className="block text-xs font-semibold text-slate-900"
            >
              Engine Preference
            </label>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Choose which LaTeX engine DailyMasteryWorksheet uses to compile
              PDFs.
            </p>
            <select
              id="dmw-engine-preference"
              value={enginePreference}
              disabled={loading || saving}
              onChange={(e) =>
                setEnginePreference(e.target.value as EnginePreference)
              }
              className="mt-2 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 shadow-2xs focus:border-slate-500 focus:outline-none disabled:opacity-60"
            >
              {ENGINE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-500">
              {
                ENGINE_OPTIONS.find((opt) => opt.value === enginePreference)
                  ?.description
              }
            </p>
          </div>

          {/* Custom Engine Binary Path */}
          <div>
            <label
              htmlFor="dmw-custom-engine-path"
              className="block text-xs font-semibold text-slate-900"
            >
              Custom Engine Binary Path{" "}
              <span className="font-normal text-slate-400">(Optional)</span>
            </label>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Override auto-discovery by pointing directly to a local{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">
                xelatex
              </code>
              ,{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">
                lualatex
              </code>
              , or{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">
                tectonic
              </code>{" "}
              executable.
            </p>
            <div className="mt-2 flex items-center gap-2">
              <input
                id="dmw-custom-engine-path"
                type="text"
                value={customEnginePath}
                disabled={loading || saving}
                onChange={(e) => setCustomEnginePath(e.target.value)}
                placeholder="e.g. /usr/local/bin/xelatex or C:\texlive\bin\win32\xelatex.exe"
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 shadow-2xs placeholder:font-sans placeholder:text-slate-400 focus:border-slate-500 focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                disabled={loading || saving}
                onClick={() => void handleBrowse()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                Browse
              </button>
              <button
                type="button"
                disabled={loading || saving || customEnginePath.length === 0}
                onClick={() => setCustomEnginePath("")}
                className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Live Detected Engine Status Card */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Cpu className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Detected Engine
                    </span>
                    {status?.available ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                        <CheckCircle2 className="h-3 w-3" />
                        {status.engine_name ?? "Ready"}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                        <AlertTriangle className="h-3 w-3" />
                        Not Found
                      </span>
                    )}
                    {status && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${
                          status.cache_warm
                            ? "bg-indigo-50 text-indigo-700 ring-indigo-200"
                            : "bg-slate-100 text-slate-600 ring-slate-200"
                        }`}
                      >
                        <Flame className="h-3 w-3" />
                        {status.cache_warm ? "Cache warm" : "Cache cold"}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px] text-slate-600">
                    {status?.engine_path ??
                      "No LaTeX engine binary detected for the current preference."}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={loading || saving}
                onClick={() => void handleSaveAndTest()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${saving ? "animate-spin" : ""}`}
                />
                {saving ? "Testing..." : "Save & Test Engine"}
              </button>
            </div>

            {saveMessage && (
              <div
                className={`mt-3 flex items-center gap-2 rounded-md px-3 py-2 text-xs ${
                  saveMessage.kind === "success"
                    ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                    : saveMessage.kind === "warning"
                      ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
                      : "bg-rose-50 text-rose-800 ring-1 ring-rose-200"
                }`}
              >
                {saveMessage.kind === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                )}
                <span>{saveMessage.text}</span>
              </div>
            )}
          </div>

          {/* Build Cache Section */}
          <div className="rounded-lg border border-slate-200 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-slate-700" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">
                    Build &amp; Engine Cache
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Compiled PDFs are cached by content hash to speed up
                    previews. Clearing the build cache forces fresh
                    recompilation without deleting Tectonic package bundles.
                  </p>
                  {status && (
                    <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                      <div className="break-all">
                        <span className="font-medium text-slate-700">
                          Builds:{" "}
                        </span>
                        <span className="font-mono">{status.builds_dir}</span>
                      </div>
                      <div className="break-all">
                        <span className="font-medium text-slate-700">
                          Tectonic cache:{" "}
                        </span>
                        <span className="font-mono">
                          {status.tectonic_cache_dir}
                        </span>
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
        </div>

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
