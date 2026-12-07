import { useCallback, useEffect, useState } from "react";
import { BookOpen, CheckCircle2, RefreshCw } from "lucide-react";
import { UpdateBanner } from "./components/UpdateBanner";
import {
  checkForNewRelease,
  isTauriRuntime,
  type ReleaseInfo,
} from "./lib/releases";

const FALLBACK_VERSION = "0.1.0";

export default function App() {
  const [appVersion, setAppVersion] = useState(FALLBACK_VERSION);
  const [availableRelease, setAvailableRelease] = useState<ReleaseInfo | null>(
    null
  );
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [lastCheckMessage, setLastCheckMessage] = useState<string | null>(null);

  const runUpdateCheck = useCallback(async (version: string, manual = false) => {
    setCheckingUpdate(true);
    if (manual) setLastCheckMessage(null);
    const release = await checkForNewRelease(version);
    setAvailableRelease(release);
    if (release) {
      setBannerDismissed(false);
      setLastCheckMessage(`v${release.version} available`);
    } else if (manual) {
      setLastCheckMessage(`Up to date (v${version})`);
    }
    setCheckingUpdate(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      let version = FALLBACK_VERSION;
      if (isTauriRuntime()) {
        try {
          const { invoke } = await import("@tauri-apps/api/core");
          const info = await invoke<{ version: string }>("get_app_info");
          if (active && info.version) {
            version = info.version;
            setAppVersion(info.version);
          }
        } catch {
          // Use fallback version if command unavailable.
        }
      }
      if (active) {
        await runUpdateCheck(version, false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [runUpdateCheck]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      {availableRelease && !bannerDismissed && (
        <UpdateBanner
          release={availableRelease}
          onDismiss={() => setBannerDismissed(true)}
        />
      )}

      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
            <BookOpen className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-slate-900">
              DailyMasteryWorksheet
            </h1>
            <p className="text-xs text-slate-500">v{appVersion}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {lastCheckMessage && (
            <span className="inline-flex items-center gap-1 text-xs text-slate-600">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              {lastCheckMessage}
            </span>
          )}
          <button
            type="button"
            onClick={() => void runUpdateCheck(appVersion, true)}
            disabled={checkingUpdate}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`}
            />
            {checkingUpdate ? "Checking..." : "Check for Updates"}
          </button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <span className="rounded-full bg-slate-200/80 px-3 py-1 text-xs font-medium text-slate-700">
          Milestone v0.1.0 Foundation
        </span>
        <h2 className="mt-4 text-2xl font-semibold tracking-tight text-slate-900">
          Clean, Fillable &amp; Print-Ready STEM Worksheets
        </h2>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-slate-600">
          The desktop shell, Rust workspace, signed release pipeline, and
          automatic release banner are ready. The interactive block editor,
          LaTeX/AcroForm compiler, and MCP agent server arrive in{" "}
          <strong>v0.2.0</strong>.
        </p>
      </main>
    </div>
  );
}
