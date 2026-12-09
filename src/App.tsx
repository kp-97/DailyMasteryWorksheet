import { useCallback, useEffect, useState } from "react";
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Download,
  GraduationCap,
  Moon,
  PenTool,
  RefreshCw,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { UpdateBanner } from "./components/UpdateBanner";
import { Sidebar } from "./components/Sidebar";
import { BlockEditor } from "./components/BlockEditor";
import { PreviewPane } from "./components/PreviewPane";
import { PaneDivider } from "./components/PaneDivider";
import { StudentView } from "./components/StudentView";
import { ExportModal } from "./components/ExportModal";
import { McpSetupModal } from "./components/McpSetupModal";
import { SettingsModal } from "./components/SettingsModal";
import { useEducatorPaneLayout } from "./hooks/useEducatorPaneLayout";
import { getAppInfo, getMcpServerStatus } from "./lib/api";
import { checkForNewRelease, type ReleaseInfo } from "./lib/releases";
import {
  applyThemeToDocument,
  resolveInitialTheme,
  saveTheme,
  toggleTheme,
  type UiTheme,
} from "./lib/theme";
import { useWorksheetStore } from "./store/useWorksheetStore";

const FALLBACK_VERSION = "0.2.2";
const IS_DEV = import.meta.env.DEV;

type AppMode = "educator" | "student";

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>("educator");
  const [appVersion, setAppVersion] = useState(FALLBACK_VERSION);
  const [availableRelease, setAvailableRelease] = useState<ReleaseInfo | null>(
    null
  );
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [lastCheckMessage, setLastCheckMessage] = useState<string | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [mcpModalOpen, setMcpModalOpen] = useState(false);
  const [mcpEnabled, setMcpEnabled] = useState(true);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [theme, setTheme] = useState<UiTheme>(() => resolveInitialTheme());
  const paneLayout = useEducatorPaneLayout();

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = toggleTheme(prev);
      saveTheme(next);
      return next;
    });
  };

  const init = useWorksheetStore((s) => s.init);
  const pollForExternalUpdates = useWorksheetStore(
    (s) => s.pollForExternalUpdates
  );
  const activeDoc = useWorksheetStore((s) => s.activeDoc);
  const saving = useWorksheetStore((s) => s.saving);
  const mcpSyncNotice = useWorksheetStore((s) => s.mcpSyncNotice);
  const dismissMcpNotice = useWorksheetStore((s) => s.dismissMcpNotice);
  const errorMessage = useWorksheetStore((s) => s.errorMessage);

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
    async function bootstrap() {
      let version = FALLBACK_VERSION;
      try {
        const info = await getAppInfo();
        if (active && info.version) {
          version = info.version;
          setAppVersion(info.version);
        }
      } catch {
        // Use fallback version if command unavailable.
      }
      if (active) {
        void init();
        void getMcpServerStatus()
          .then((srv) => {
            if (active) setMcpEnabled(srv.mcp_enabled);
          })
          .catch(() => {});
        if (!IS_DEV) {
          void runUpdateCheck(version, false);
        }
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, [init, runUpdateCheck]);

  // Lightweight 3s revision polling for live sync with dmw-mcp
  useEffect(() => {
    const timer = setInterval(() => {
      void pollForExternalUpdates();
    }, 3000);
    return () => clearInterval(timer);
  }, [pollForExternalUpdates]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-slate-50 text-slate-900">
      {availableRelease && !bannerDismissed && (
        <UpdateBanner
          release={availableRelease}
          onDismiss={() => setBannerDismissed(true)}
        />
      )}

      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
            <BookOpen className="h-3.5 w-3.5" />
          </div>
          <div className="flex items-baseline gap-2 truncate">
            <h1 className="text-sm font-semibold tracking-tight text-slate-900">
              DailyMasteryWorksheet
            </h1>
            <span className="text-[11px] text-slate-400">v{appVersion}</span>
            {IS_DEV && (
              <span
                title="Running local development build"
                className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 ring-1 ring-amber-200"
              >
                dev
              </span>
            )}
          </div>

          {appMode === "educator" && activeDoc && (
            <span className="hidden rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 md:inline-block">
              {saving ? "Saving..." : "Saved"}
            </span>
          )}

          {appMode === "educator" && mcpSyncNotice && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200">
              <Bot className="h-3 w-3" />
              {mcpSyncNotice}
              <button
                type="button"
                onClick={dismissMcpNotice}
                aria-label="Dismiss MCP sync notice"
                className="rounded-full p-0.5 hover:bg-indigo-100"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          )}
        </div>

        {/* Educator / Student mode segmented pill toggle */}
        <div
          role="group"
          aria-label="Application mode"
          className="inline-flex shrink-0 items-center rounded-full border border-slate-200 bg-slate-100 p-0.5"
        >
          <button
            type="button"
            aria-pressed={appMode === "educator"}
            onClick={() => setAppMode("educator")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
              appMode === "educator"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            Educator
          </button>
          <button
            type="button"
            aria-pressed={appMode === "student"}
            onClick={() => setAppMode("student")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
              appMode === "student"
                ? "bg-slate-900 text-white shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <GraduationCap className="h-3.5 w-3.5" />
            Student
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {lastCheckMessage && (
            <span className="hidden items-center gap-1 text-xs text-slate-500 lg:inline-flex">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              {lastCheckMessage}
            </span>
          )}

          <button
            type="button"
            onClick={() => void runUpdateCheck(appVersion, true)}
            disabled={checkingUpdate}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingUpdate ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">
              {checkingUpdate ? "Checking..." : "Updates"}
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleTheme}
            aria-label={
              theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
            }
            aria-pressed={theme === "dark"}
            title={
              theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
            }
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5" />
            ) : (
              <Moon className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            aria-label="LaTeX Engine Settings"
            title="LaTeX Engine Settings"
            className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>

          {appMode === "educator" && (
            <button
              type="button"
              disabled={!activeDoc}
              onClick={() => setExportModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </button>
          )}
        </div>
      </header>

      {errorMessage && (
        <div className="shrink-0 border-b border-rose-200 bg-rose-50 px-4 py-1.5 text-xs text-rose-800">
          {errorMessage}
        </div>
      )}

      <main
        ref={paneLayout.containerRef}
        className="flex min-h-0 flex-1 overflow-hidden"
      >
        {appMode === "student" ? (
          <StudentView />
        ) : (
          <>
            <Sidebar
              width={paneLayout.sidebarWidth}
              onOpenMcpModal={() => setMcpModalOpen(true)}
              onOpenSettings={() => setSettingsModalOpen(true)}
              mcpEnabled={mcpEnabled}
            />
            <PaneDivider
              label="Resize worksheet navigator"
              title="Drag to resize navigator · Double-click to reset"
              valueNow={paneLayout.sidebarWidth}
              valueMin={paneLayout.minSidebarWidth}
              valueMax={paneLayout.maxSidebarWidth}
              onDragStart={paneLayout.beginSidebarResize}
              onDrag={paneLayout.dragSidebarResize}
              onDragEnd={paneLayout.endResize}
              onStep={paneLayout.stepSidebarWidth}
              onReset={paneLayout.resetSidebarWidth}
            />
            <BlockEditor />
            <PaneDivider
              label="Resize preview pane"
              title="Drag to resize preview · Double-click to reset"
              valueNow={paneLayout.previewWidth}
              valueMin={paneLayout.minPreviewWidth}
              valueMax={paneLayout.maxPreviewWidth}
              onDragStart={paneLayout.beginPreviewResize}
              onDrag={paneLayout.dragPreviewResize}
              onDragEnd={paneLayout.endResize}
              onStep={paneLayout.stepPreviewWidth}
              onReset={paneLayout.resetPreviewWidth}
            />
            <PreviewPane width={paneLayout.previewWidth} />
          </>
        )}
      </main>

      {appMode === "educator" && (
        <>
          <ExportModal
            open={exportModalOpen}
            onClose={() => setExportModalOpen(false)}
          />
          <McpSetupModal
            open={mcpModalOpen}
            onClose={() => setMcpModalOpen(false)}
            onStatusChange={(srv) => setMcpEnabled(srv.mcp_enabled)}
          />
        </>
      )}

      <SettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
      />
    </div>
  );
}
