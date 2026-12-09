import { ExternalLink, FolderOpen, FolderSync, RefreshCw, Settings2 } from "lucide-react";
import { isTauriRuntime } from "../../lib/releases";
import { useWorksheetStore } from "../../store/useWorksheetStore";

interface WorkspaceBarProps {
  onOpenSettings?: () => void;
}

function folderDisplayName(rawPath: string | undefined): string {
  if (!rawPath) return "workspace";
  const normalized = rawPath.replace(/\\/g, "/").replace(/\/+$/, "");
  const parts = normalized.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? "workspace";
}

export function WorkspaceBar({ onOpenSettings }: WorkspaceBarProps) {
  const workspaceInfo = useWorksheetStore((s) => s.workspaceInfo);
  const syncingWorkspace = useWorksheetStore((s) => s.syncingWorkspace);
  const syncWorkspaceNow = useWorksheetStore((s) => s.syncWorkspaceNow);
  const mountWorkspaceFolder = useWorksheetStore((s) => s.mountWorkspaceFolder);

  const handlePickWorkspaceFolder = async () => {
    if (!isTauriRuntime()) {
      onOpenSettings?.();
      return;
    }
    const { open: openDialog } = await import("@tauri-apps/plugin-dialog");
    const selected = await openDialog({
      directory: true,
      multiple: false,
      title: "Select Workspace Folder to Mount",
      defaultPath: workspaceInfo?.workspace_dir || undefined,
    });
    if (typeof selected === "string" && selected.trim().length > 0) {
      await mountWorkspaceFolder(selected, false);
    }
  };

  const handleRevealInExplorer = async () => {
    if (!isTauriRuntime() || !workspaceInfo?.workspace_dir) return;
    try {
      const { openPath } = await import("@tauri-apps/plugin-opener");
      await openPath(workspaceInfo.workspace_dir);
    } catch {
      // Non-fatal if OS explorer open fails
    }
  };

  const displayName = folderDisplayName(workspaceInfo?.workspace_dir);

  return (
    <div className="border-t border-slate-200 bg-slate-50/70 px-3 py-2">
      <div className="flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={() => void handlePickWorkspaceFolder()}
          title={
            workspaceInfo
              ? `Mounted workspace: ${workspaceInfo.workspace_dir}\nClick to mount or switch folder`
              : "Mount a local workspace folder"
          }
          className="group flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition hover:bg-slate-200/70"
        >
          <FolderSync className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
          <span className="truncate text-[11px] font-semibold text-slate-700 group-hover:text-slate-900">
            {displayName}
          </span>
          {workspaceInfo?.is_custom && (
            <span className="shrink-0 rounded bg-indigo-100 px-1 py-0.2 text-[9px] font-semibold text-indigo-700">
              Mounted
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={syncingWorkspace}
            onClick={() => void syncWorkspaceNow()}
            title="Sync workspace folder now"
            className="rounded p-1 text-slate-500 transition hover:bg-slate-200/80 hover:text-slate-800 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${syncingWorkspace ? "animate-spin" : ""}`}
            />
          </button>
          <button
            type="button"
            onClick={() => void handlePickWorkspaceFolder()}
            title="Mount or switch workspace folder"
            className="rounded p-1 text-slate-500 transition hover:bg-slate-200/80 hover:text-slate-800"
          >
            <FolderOpen className="h-3 w-3" />
          </button>
          {isTauriRuntime() && workspaceInfo?.workspace_dir && (
            <button
              type="button"
              onClick={() => void handleRevealInExplorer()}
              title="Open workspace folder in File Explorer"
              className="rounded p-1 text-slate-500 transition hover:bg-slate-200/80 hover:text-slate-800"
            >
              <ExternalLink className="h-3 w-3" />
            </button>
          )}
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="Workspace migration & settings"
              className="rounded p-1 text-slate-500 transition hover:bg-slate-200/80 hover:text-slate-800"
            >
              <Settings2 className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
