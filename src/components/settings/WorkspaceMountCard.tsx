import { useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ExternalLink,
  FolderOutput,
  FolderSync,
  RotateCcw,
} from "lucide-react";
import { isTauriRuntime } from "../../lib/releases";
import { useWorksheetStore } from "../../store/useWorksheetStore";

interface WorkspaceMountCardProps {
  onWorkspaceDirChanged?: (newDir: string | null) => void;
}

export function WorkspaceMountCard({
  onWorkspaceDirChanged,
}: WorkspaceMountCardProps) {
  const workspaceInfo = useWorksheetStore((s) => s.workspaceInfo);
  const syncingWorkspace = useWorksheetStore((s) => s.syncingWorkspace);
  const mountWorkspaceFolder = useWorksheetStore((s) => s.mountWorkspaceFolder);

  const [notice, setNotice] = useState<{
    kind: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  const pickDirectory = async (title: string): Promise<string | null> => {
    if (!isTauriRuntime()) {
      setNotice({
        kind: "warning",
        text: "Native folder picker requires the desktop app runtime (Tauri).",
      });
      return null;
    }
    const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title,
      defaultPath: workspaceInfo?.workspace_dir || undefined,
    });
    return typeof selected === "string" && selected.trim().length > 0
      ? selected.trim()
      : null;
  };

  const handleSwitchFolder = async () => {
    setNotice(null);
    const dir = await pickDirectory("Select Workspace Folder to Mount");
    if (!dir) return;
    const report = await mountWorkspaceFolder(dir, false);
    if (report) {
      onWorkspaceDirChanged?.(dir);
      setNotice({
        kind: "success",
        text: `Mounted folder (${report.added_worksheets} worksheet(s), ${report.added_folders} folder(s) loaded).`,
      });
    }
  };

  const handleMigrateAndMount = async () => {
    setNotice(null);
    const dir = await pickDirectory(
      "Select Destination Folder to Export Current Library & Mount"
    );
    if (!dir) return;
    const report = await mountWorkspaceFolder(dir, true);
    if (report) {
      onWorkspaceDirChanged?.(dir);
      setNotice({
        kind: "success",
        text: `Exported ${report.exported_worksheets} worksheet(s) and mounted workspace folder.`,
      });
    }
  };

  const handleResetDefault = async () => {
    setNotice(null);
    const report = await mountWorkspaceFolder(null, false);
    if (report) {
      onWorkspaceDirChanged?.(null);
      setNotice({
        kind: "success",
        text: "Reverted to default application workspace directory.",
      });
    }
  };

  const handleOpenInExplorer = async () => {
    if (!isTauriRuntime() || !workspaceInfo?.workspace_dir) return;
    try {
      const { openPath } = await import("@tauri-apps/plugin-opener");
      await openPath(workspaceInfo.workspace_dir);
    } catch {
      // Ignore if unable to open
    }
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <FolderSync className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-900">
                Mounted Workspace Folder
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${
                  workspaceInfo?.is_custom
                    ? "bg-indigo-50 text-indigo-700 ring-indigo-200"
                    : "bg-slate-100 text-slate-600 ring-slate-200"
                }`}
              >
                {workspaceInfo?.is_custom ? "Custom Mount" : "Default"}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Syncs nested folders,{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">
                .dmw.json
              </code>
              ,{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">
                .tex
              </code>
              , and compiled{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 text-[10px]">
                .pdf
              </code>{" "}
              files 1:1 with your local drive (OneDrive, Google Drive, Dropbox,
              or Git).
            </p>
            <p className="mt-1.5 break-all font-mono text-[11px] text-slate-700">
              {workspaceInfo?.workspace_dir ?? "Loading workspace path..."}
            </p>
          </div>
        </div>

        {isTauriRuntime() && workspaceInfo?.workspace_dir && (
          <button
            type="button"
            onClick={() => void handleOpenInExplorer()}
            title="Open in File Explorer"
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open
          </button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={syncingWorkspace}
          onClick={() => void handleSwitchFolder()}
          className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-2xs transition hover:bg-slate-800 disabled:opacity-50"
        >
          <ArrowRightLeft className="h-3.5 w-3.5" />
          Mount / Switch Folder...
        </button>

        <button
          type="button"
          disabled={syncingWorkspace}
          onClick={() => void handleMigrateAndMount()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <FolderOutput className="h-3.5 w-3.5" />
          Export Library &amp; Mount...
        </button>

        {workspaceInfo?.is_custom && (
          <button
            type="button"
            disabled={syncingWorkspace}
            onClick={() => void handleResetDefault()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Default
          </button>
        )}
      </div>

      {notice && (
        <div
          className={`mt-3 flex items-center gap-2 rounded-md px-3 py-2 text-xs ${
            notice.kind === "success"
              ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
              : notice.kind === "warning"
                ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
                : "bg-rose-50 text-rose-800 ring-1 ring-rose-200"
          }`}
        >
          {notice.kind === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}
    </div>
  );
}
