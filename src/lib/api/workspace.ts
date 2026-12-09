import { isTauriRuntime } from "../releases";
import type { WorkspaceInfo, WorkspaceSyncReport } from "../../types/worksheet";
import { tauriInvoke } from "./invoke";

let mockWorkspaceDir = "~/.daily-mastery-worksheet/workspace";
const DEFAULT_MOCK_WORKSPACE_DIR = "~/.daily-mastery-worksheet/workspace";

export async function getWorkspaceInfo(): Promise<WorkspaceInfo> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorkspaceInfo>("get_workspace_info_cmd");
  }
  return {
    workspace_dir: mockWorkspaceDir,
    default_workspace_dir: DEFAULT_MOCK_WORKSPACE_DIR,
    is_custom: mockWorkspaceDir !== DEFAULT_MOCK_WORKSPACE_DIR,
  };
}

export async function syncWorkspaceCmd(): Promise<WorkspaceSyncReport> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorkspaceSyncReport>("sync_workspace_cmd");
  }
  return {
    workspace_dir: mockWorkspaceDir,
    added_folders: 0,
    removed_folders: 0,
    added_worksheets: 0,
    updated_worksheets: 0,
    moved_worksheets: 0,
    removed_worksheets: 0,
    exported_worksheets: 0,
  };
}

export async function mountWorkspaceCmd(
  targetDir: string | null,
  migrateExisting: boolean
): Promise<WorkspaceSyncReport> {
  if (isTauriRuntime()) {
    return tauriInvoke<WorkspaceSyncReport>("mount_workspace_cmd", {
      targetDir,
      migrateExisting,
    });
  }
  mockWorkspaceDir = targetDir?.trim() || DEFAULT_MOCK_WORKSPACE_DIR;
  return {
    workspace_dir: mockWorkspaceDir,
    added_folders: 0,
    removed_folders: 0,
    added_worksheets: 0,
    updated_worksheets: 0,
    moved_worksheets: 0,
    removed_worksheets: 0,
    exported_worksheets: migrateExisting ? 1 : 0,
  };
}
