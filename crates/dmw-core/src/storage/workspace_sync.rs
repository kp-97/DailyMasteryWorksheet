use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use chrono::Utc;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::schema::WorksheetDocument;
use crate::settings::{load_settings_from, save_settings_to};
use crate::validate::{has_errors, validate_worksheet};

use super::fs_helpers::{
    copy_companion_file_set, file_mtime_ms, move_companion_file_set, rel_to_os_path,
    resolve_folder_rel_path, slugify_worksheet_stem, write_dmw_json_file,
};
use super::workspace_scan::{
    choose_free_disk_stem, docs_semantically_differ, hydrate_legacy_db_items, load_db_worksheets,
    load_folder_rel_map, scan_workspace_tree, upsert_worksheet_row, DbWorksheetRow,
    DiskWorksheetFile,
};
use super::{StorageResult, WorksheetRepository};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkspaceInfo {
    pub workspace_dir: String,
    pub default_workspace_dir: String,
    pub is_custom: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct WorkspaceSyncReport {
    pub workspace_dir: String,
    pub added_folders: usize,
    pub removed_folders: usize,
    pub added_worksheets: usize,
    pub updated_worksheets: usize,
    pub moved_worksheets: usize,
    pub removed_worksheets: usize,
    pub exported_worksheets: usize,
}

impl WorksheetRepository {
    pub fn workspace_info(&self) -> WorkspaceInfo {
        let settings = load_settings_from(&self.settings_path());
        let default_dir = self.default_workspace_root();
        let active_dir = settings
            .workspace_dir
            .as_ref()
            .map(PathBuf::from)
            .unwrap_or_else(|| default_dir.clone());
        WorkspaceInfo {
            workspace_dir: active_dir.to_string_lossy().to_string(),
            default_workspace_dir: default_dir.to_string_lossy().to_string(),
            is_custom: settings.workspace_dir.is_some(),
        }
    }

    /// Mounts or switches the active workspace folder (`target_dir = None` resets to default).
    /// When `migrate_existing` is `true`, exports/copies all current SQLite folders,
    /// `.dmw.json`, `.tex`, and `.pdf` companion files into `new_root` before indexing it.
    pub fn mount_workspace(
        &self,
        target_dir: Option<&Path>,
        migrate_existing: bool,
    ) -> StorageResult<WorkspaceSyncReport> {
        let _ = self.sync_workspace();

        let old_root = self.workspace_root();
        let new_root = target_dir
            .map(Path::to_path_buf)
            .unwrap_or_else(|| self.default_workspace_root());
        std::fs::create_dir_all(&new_root)?;

        let mut migrated_count = 0usize;
        if migrate_existing && old_root != new_root {
            migrated_count = self.export_library_into_directory(&old_root, &new_root)?;
        }

        let mut settings = load_settings_from(&self.settings_path());
        settings.workspace_dir = target_dir.map(|p| p.to_string_lossy().to_string());
        save_settings_to(&self.settings_path(), &settings)?;

        if old_root != new_root {
            let conn = self.connect()?;
            conn.execute_batch("DELETE FROM worksheets; DELETE FROM folders;")?;
        }

        let mut report = self.sync_workspace()?;
        report.exported_worksheets += migrated_count;
        Ok(report)
    }

    fn export_library_into_directory(
        &self,
        old_root: &Path,
        new_root: &Path,
    ) -> StorageResult<usize> {
        let conn = self.connect()?;
        let folder_rels: Vec<String> = {
            let mut stmt =
                conn.prepare("SELECT rel_path FROM folders WHERE rel_path IS NOT NULL")?;
            let rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
            rows.collect::<Result<Vec<_>, _>>()?
        };
        for rel in folder_rels {
            std::fs::create_dir_all(rel_to_os_path(new_root, &rel))?;
        }

        let ws_rows: Vec<(Option<String>, Option<String>, String)> = {
            let mut stmt = conn.prepare("SELECT folder_id, file_stem, doc_json FROM worksheets")?;
            let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            rows.collect::<Result<Vec<_>, _>>()?
        };

        let mut exported = 0usize;
        for (folder_id, stem_opt, doc_json) in ws_rows {
            let doc: WorksheetDocument = serde_json::from_str(&doc_json)?;
            let folder_rel = resolve_folder_rel_path(&conn, folder_id.as_deref())?;
            let dst_dir = rel_to_os_path(new_root, &folder_rel);
            std::fs::create_dir_all(&dst_dir)?;

            let base_stem = stem_opt
                .clone()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| slugify_worksheet_stem(&doc.metadata.title));
            let dst_stem = choose_free_disk_stem(&dst_dir, &base_stem, &doc.id);

            if let Some(src_stem) = stem_opt.as_deref().filter(|s| !s.is_empty()) {
                let src_dir = rel_to_os_path(old_root, &folder_rel);
                let _ = copy_companion_file_set(&src_dir, src_stem, &dst_dir, &dst_stem);
            }
            write_dmw_json_file(&dst_dir, &dst_stem, &doc)?;
            exported += 1;
        }
        Ok(exported)
    }

    /// Synchronizes the SQLite folder/worksheet index with the active mounted workspace folder.
    pub fn sync_workspace(&self) -> StorageResult<WorkspaceSyncReport> {
        let root = self.workspace_root();
        std::fs::create_dir_all(&root)?;

        let mut report = WorkspaceSyncReport {
            workspace_dir: root.to_string_lossy().to_string(),
            ..Default::default()
        };

        let conn = self.connect()?;
        report.exported_worksheets += hydrate_legacy_db_items(&conn, &root)?;

        let mut disk_dirs: Vec<(String, String, Option<String>)> = Vec::new();
        let mut disk_files: Vec<DiskWorksheetFile> = Vec::new();
        scan_workspace_tree(&root, "", &mut disk_dirs, &mut disk_files)?;
        disk_dirs.sort_by_key(|(rel, _, _)| rel.matches('/').count());

        // 1. Reconcile directories -> DB folders
        let mut rel_lower_to_id = load_folder_rel_map(&conn)?;
        for (rel, dir_name, parent_rel) in &disk_dirs {
            let parent_id = parent_rel
                .as_ref()
                .and_then(|pr| rel_lower_to_id.get(&pr.to_lowercase()).cloned());
            let key = rel.to_lowercase();
            if let Some(existing_id) = rel_lower_to_id.get(&key).cloned() {
                conn.execute(
                    "UPDATE folders SET name = ?1, parent_id = ?2, rel_path = ?3 WHERE id = ?4",
                    params![dir_name, parent_id, rel, existing_id],
                )?;
            } else {
                let fid = format!("fld_{}", Uuid::new_v4().simple());
                conn.execute(
                    "INSERT INTO folders (id, name, parent_id, created_at, rel_path)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![fid, dir_name, parent_id, Utc::now().to_rfc3339(), rel],
                )?;
                rel_lower_to_id.insert(key, fid);
                report.added_folders += 1;
            }
        }

        // 2. Reconcile `.dmw.json` files <-> DB worksheets
        let db_rows = load_db_worksheets(&conn)?;
        let mut db_by_path: HashMap<(String, String), DbWorksheetRow> = HashMap::new();
        let mut db_by_id: HashMap<String, DbWorksheetRow> = HashMap::new();
        for row in db_rows {
            db_by_path.insert(
                (row.dir_rel.to_lowercase(), row.file_stem.to_lowercase()),
                row.clone(),
            );
            db_by_id.insert(row.id.clone(), row);
        }

        let mut seen_ids: HashSet<String> = HashSet::new();
        let mut pending_files: Vec<&DiskWorksheetFile> = Vec::new();

        for df in &disk_files {
            let path_key = (df.dir_rel.to_lowercase(), df.stem.to_lowercase());
            if let Some(db_ws) = db_by_path.get(&path_key) {
                if df.mtime_ms.is_some() && db_ws.file_mtime_ms == df.mtime_ms {
                    seen_ids.insert(db_ws.id.clone());
                    continue;
                }
            }
            pending_files.push(df);
        }

        for df in pending_files {
            let path_key = (df.dir_rel.to_lowercase(), df.stem.to_lowercase());
            let preserve_existing_at_path = |seen: &mut HashSet<String>| {
                if let Some(existing) = db_by_path.get(&path_key) {
                    seen.insert(existing.id.clone());
                }
            };

            let Ok(raw) = std::fs::read_to_string(&df.full_path) else {
                preserve_existing_at_path(&mut seen_ids);
                continue;
            };
            let Ok(mut disk_doc) = serde_json::from_str::<WorksheetDocument>(&raw) else {
                preserve_existing_at_path(&mut seen_ids);
                continue;
            };
            if has_errors(&validate_worksheet(&disk_doc)) {
                preserve_existing_at_path(&mut seen_ids);
                continue;
            }

            let target_folder_id = if df.dir_rel.is_empty() {
                None
            } else {
                rel_lower_to_id.get(&df.dir_rel.to_lowercase()).cloned()
            };

            // Case A: Modified in-place at the same relative path
            if let Some(db_ws) = db_by_path.get(&path_key) {
                disk_doc.id = db_ws.id.clone();
                if docs_semantically_differ(&db_ws.doc_json, &disk_doc) {
                    disk_doc.revision = db_ws.revision.max(disk_doc.revision) + 1;
                    disk_doc.updated_at = Utc::now();
                    upsert_worksheet_row(
                        &conn,
                        &disk_doc,
                        target_folder_id.as_deref(),
                        &df.stem,
                        df.mtime_ms,
                    )?;
                    report.updated_worksheets += 1;
                } else {
                    conn.execute(
                        "UPDATE worksheets SET file_mtime_ms = ?1, file_stem = ?2 WHERE id = ?3",
                        params![df.mtime_ms, df.stem, db_ws.id],
                    )?;
                }
                seen_ids.insert(db_ws.id.clone());
                continue;
            }

            // Case B: Moved or renamed in File Explorer (old path no longer exists on disk)
            let moved_from = (!disk_doc.id.trim().is_empty() && !seen_ids.contains(&disk_doc.id))
                .then(|| db_by_id.get(&disk_doc.id))
                .flatten()
                .filter(|prev| {
                    let old_path = rel_to_os_path(&root, &prev.dir_rel)
                        .join(format!("{}.dmw.json", prev.file_stem));
                    !old_path.is_file()
                });

            if let Some(prev) = moved_from {
                let old_dir = rel_to_os_path(&root, &prev.dir_rel);
                let new_dir = rel_to_os_path(&root, &df.dir_rel);
                let _ = move_companion_file_set(&old_dir, &prev.file_stem, &new_dir, &df.stem);

                let changed = docs_semantically_differ(&prev.doc_json, &disk_doc)
                    || prev.folder_id != target_folder_id;
                disk_doc.revision = if changed {
                    prev.revision.max(disk_doc.revision) + 1
                } else {
                    prev.revision.max(disk_doc.revision)
                };
                if changed {
                    disk_doc.updated_at = Utc::now();
                }
                let latest_mtime = file_mtime_ms(&df.full_path).or(df.mtime_ms);
                upsert_worksheet_row(
                    &conn,
                    &disk_doc,
                    target_folder_id.as_deref(),
                    &df.stem,
                    latest_mtime,
                )?;
                seen_ids.insert(disk_doc.id.clone());
                report.moved_worksheets += 1;
                continue;
            }

            // Case C: Brand-new external `.dmw.json` or copy-pasted duplicate file
            let mut mtime = df.mtime_ms;
            if disk_doc.id.trim().is_empty()
                || seen_ids.contains(&disk_doc.id)
                || db_by_id.contains_key(&disk_doc.id)
            {
                let now = Utc::now();
                disk_doc.id = format!("ws_{}", Uuid::new_v4().simple());
                disk_doc.revision = 1;
                disk_doc.created_at = now;
                disk_doc.updated_at = now;
                let dir = rel_to_os_path(&root, &df.dir_rel);
                if let Ok(written_mtime) = write_dmw_json_file(&dir, &df.stem, &disk_doc) {
                    mtime = Some(written_mtime);
                }
            }
            upsert_worksheet_row(
                &conn,
                &disk_doc,
                target_folder_id.as_deref(),
                &df.stem,
                mtime,
            )?;
            seen_ids.insert(disk_doc.id.clone());
            report.added_worksheets += 1;
        }

        // 3. Prune worksheets & folders deleted externally
        for db_ws in db_by_id.values() {
            if !seen_ids.contains(&db_ws.id) {
                conn.execute("DELETE FROM worksheets WHERE id = ?1", params![db_ws.id])?;
                report.removed_worksheets += 1;
            }
        }

        let all_db_folders: Vec<(String, String)> = {
            let mut stmt =
                conn.prepare("SELECT id, rel_path FROM folders WHERE rel_path IS NOT NULL")?;
            let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?;
            rows.collect::<Result<Vec<_>, _>>()?
        };
        for (fid, rel) in all_db_folders {
            if !rel_to_os_path(&root, &rel).is_dir() {
                conn.execute("DELETE FROM folders WHERE id = ?1", params![fid])?;
                report.removed_folders += 1;
            }
        }

        Ok(report)
    }
}
