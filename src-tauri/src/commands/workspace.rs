use std::path::PathBuf;

use dmw_core::storage::{WorkspaceInfo, WorkspaceSyncReport};
use dmw_latex::workspace_files::sync_missing_workspace_tex;

use super::worksheets::open_repo;

#[tauri::command]
pub(crate) fn get_workspace_info_cmd() -> Result<WorkspaceInfo, String> {
    let repo = open_repo()?;
    Ok(repo.workspace_info())
}

#[tauri::command]
pub(crate) fn sync_workspace_cmd() -> Result<WorkspaceSyncReport, String> {
    let repo = open_repo()?;
    let report = repo.sync_workspace().map_err(|e| e.to_string())?;
    if report.added_worksheets > 0
        || report.updated_worksheets > 0
        || report.exported_worksheets > 0
    {
        sync_missing_workspace_tex(&repo);
    }
    Ok(report)
}

#[tauri::command]
pub(crate) fn mount_workspace_cmd(
    target_dir: Option<String>,
    migrate_existing: bool,
) -> Result<WorkspaceSyncReport, String> {
    let repo = open_repo()?;
    let clean_target = target_dir
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    let report = repo
        .mount_workspace(clean_target.as_deref(), migrate_existing)
        .map_err(|e| e.to_string())?;
    sync_missing_workspace_tex(&repo);
    Ok(report)
}
