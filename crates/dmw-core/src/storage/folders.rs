use chrono::{DateTime, Utc};
use rusqlite::{params, Connection, OptionalExtension};

use crate::schema::Folder;

use super::fs_helpers::{
    choose_unique_folder_rel, choose_unique_stem, file_mtime_ms, move_companion_file_set,
    move_dir_with_fallback, rel_to_os_path, resolve_folder_rel_path, slugify_worksheet_stem,
};
use super::{StorageError, StorageResult, WorksheetRepository};

impl WorksheetRepository {
    pub fn list_folders(&self) -> StorageResult<Vec<Folder>> {
        let conn = self.connect()?;
        let mut stmt = conn.prepare(
            "SELECT id, name, parent_id, created_at FROM folders ORDER BY name COLLATE NOCASE ASC, created_at ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, String>(3)?,
            ))
        })?;

        let mut folders = Vec::new();
        for row in rows {
            let (id, name, parent_id, created_at_str) = row?;
            let created_at = DateTime::parse_from_rfc3339(&created_at_str)
                .map(|dt| dt.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now());
            folders.push(Folder {
                id,
                name,
                parent_id,
                created_at,
            });
        }
        Ok(folders)
    }

    pub fn create_folder(&self, name: &str, parent_id: Option<&str>) -> StorageResult<Folder> {
        let conn = self.connect()?;
        if let Some(pid) = parent_id {
            let exists: Option<i64> = conn
                .query_row("SELECT 1 FROM folders WHERE id = ?1", params![pid], |row| {
                    row.get(0)
                })
                .optional()?;
            if exists.is_none() {
                return Err(StorageError::FolderNotFound(pid.to_string()));
            }
        }
        let clean_name = name.trim();
        let clean_name = if clean_name.is_empty() {
            "New Folder".to_string()
        } else {
            clean_name.to_string()
        };

        let root = self.workspace_root();
        let parent_rel = resolve_folder_rel_path(&conn, parent_id)?;
        let rel_path =
            choose_unique_folder_rel(&conn, &root, &parent_rel, &clean_name, None, true)?;
        std::fs::create_dir_all(rel_to_os_path(&root, &rel_path))?;

        let folder = Folder {
            id: format!("fld_{}", uuid::Uuid::new_v4().simple()),
            name: clean_name,
            parent_id: parent_id.map(str::to_string),
            created_at: Utc::now(),
        };
        conn.execute(
            "INSERT INTO folders (id, name, parent_id, created_at, rel_path) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                folder.id,
                folder.name,
                folder.parent_id,
                folder.created_at.to_rfc3339(),
                rel_path
            ],
        )?;
        Ok(folder)
    }

    pub fn rename_folder(&self, id: &str, name: &str) -> StorageResult<Folder> {
        let mut conn = self.connect()?;
        let clean_name = name.trim();
        let clean_name = if clean_name.is_empty() {
            "Untitled Folder".to_string()
        } else {
            clean_name.to_string()
        };

        let row: Option<(Option<String>, String)> = conn
            .query_row(
                "SELECT parent_id, created_at FROM folders WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((parent_id, created_at_str)) = row else {
            return Err(StorageError::FolderNotFound(id.to_string()));
        };

        let root = self.workspace_root();
        let old_rel = resolve_folder_rel_path(&conn, Some(id))?;
        let parent_rel = resolve_folder_rel_path(&conn, parent_id.as_deref())?;
        let same_case_insensitive = {
            let candidate_seg = super::fs_helpers::sanitize_folder_segment(&clean_name);
            let candidate = if parent_rel.is_empty() {
                candidate_seg
            } else {
                format!("{parent_rel}/{candidate_seg}")
            };
            old_rel.eq_ignore_ascii_case(&candidate)
        };
        let new_rel = choose_unique_folder_rel(
            &conn,
            &root,
            &parent_rel,
            &clean_name,
            Some(id),
            same_case_insensitive,
        )?;

        if old_rel != new_rel {
            let old_os = rel_to_os_path(&root, &old_rel);
            let new_os = rel_to_os_path(&root, &new_rel);
            if old_os.exists() {
                move_dir_with_fallback(&old_os, &new_os)?;
            } else {
                std::fs::create_dir_all(&new_os)?;
            }
        }

        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE folders SET name = ?1, rel_path = ?2 WHERE id = ?3",
            params![clean_name, new_rel, id],
        )?;
        update_descendant_rel_paths(&tx, &old_rel, &new_rel)?;
        tx.commit()?;

        let created_at = DateTime::parse_from_rfc3339(&created_at_str)
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now());

        Ok(Folder {
            id: id.to_string(),
            name: clean_name,
            parent_id,
            created_at,
        })
    }

    pub fn move_folder(&self, id: &str, parent_id: Option<&str>) -> StorageResult<()> {
        let mut conn = self.connect()?;

        let name: Option<String> = conn
            .query_row("SELECT name FROM folders WHERE id = ?1", params![id], |r| {
                r.get(0)
            })
            .optional()?;
        let Some(folder_name) = name else {
            return Err(StorageError::FolderNotFound(id.to_string()));
        };

        if let Some(pid) = parent_id {
            if pid == id {
                return Err(StorageError::InvalidFolderMove(
                    "Cannot move a folder into itself.".to_string(),
                ));
            }
            let parent_exists: Option<i64> = conn
                .query_row("SELECT 1 FROM folders WHERE id = ?1", params![pid], |row| {
                    row.get(0)
                })
                .optional()?;
            if parent_exists.is_none() {
                return Err(StorageError::FolderNotFound(pid.to_string()));
            }

            let mut cursor = Some(pid.to_string());
            while let Some(curr) = cursor {
                if curr == id {
                    return Err(StorageError::InvalidFolderMove(
                        "Cannot move a folder into one of its own subfolders.".to_string(),
                    ));
                }
                cursor = conn
                    .query_row(
                        "SELECT parent_id FROM folders WHERE id = ?1",
                        params![curr],
                        |row| row.get::<_, Option<String>>(0),
                    )
                    .optional()?
                    .flatten();
            }
        }

        let root = self.workspace_root();
        let old_rel = resolve_folder_rel_path(&conn, Some(id))?;
        let parent_rel = resolve_folder_rel_path(&conn, parent_id)?;
        let new_rel = if old_rel == parent_rel {
            old_rel.clone()
        } else {
            choose_unique_folder_rel(&conn, &root, &parent_rel, &folder_name, Some(id), false)?
        };

        if old_rel != new_rel {
            let old_os = rel_to_os_path(&root, &old_rel);
            let new_os = rel_to_os_path(&root, &new_rel);
            if old_os.exists() {
                move_dir_with_fallback(&old_os, &new_os)?;
            } else {
                std::fs::create_dir_all(&new_os)?;
            }
        }

        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE folders SET parent_id = ?1, rel_path = ?2 WHERE id = ?3",
            params![parent_id, new_rel, id],
        )?;
        update_descendant_rel_paths(&tx, &old_rel, &new_rel)?;
        tx.commit()?;
        Ok(())
    }

    pub fn delete_folder(&self, id: &str) -> StorageResult<()> {
        let mut conn = self.connect()?;
        let parent_opt: Option<Option<String>> = conn
            .query_row(
                "SELECT parent_id FROM folders WHERE id = ?1",
                params![id],
                |row| row.get::<_, Option<String>>(0),
            )
            .optional()?;
        let Some(promoted_parent) = parent_opt else {
            return Err(StorageError::FolderNotFound(id.to_string()));
        };

        let root = self.workspace_root();
        let old_rel = resolve_folder_rel_path(&conn, Some(id))?;
        let promoted_rel = resolve_folder_rel_path(&conn, promoted_parent.as_deref())?;
        let old_os_dir = rel_to_os_path(&root, &old_rel);
        let promoted_os_dir = rel_to_os_path(&root, &promoted_rel);

        // Collect direct child folders & direct worksheets to promote on disk as well
        let child_folders: Vec<(String, String)> = {
            let mut stmt = conn.prepare("SELECT id, name FROM folders WHERE parent_id = ?1")?;
            let rows = stmt.query_map(params![id], |r| Ok((r.get(0)?, r.get(1)?)))?;
            rows.collect::<Result<Vec<_>, _>>()?
        };
        let child_worksheets: Vec<(String, String, Option<String>)> = {
            let mut stmt =
                conn.prepare("SELECT id, title, file_stem FROM worksheets WHERE folder_id = ?1")?;
            let rows = stmt.query_map(params![id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
            rows.collect::<Result<Vec<_>, _>>()?
        };

        // 1. Move direct child folders on disk up to `promoted_parent`
        let mut child_rel_updates = Vec::new();
        for (child_id, child_name) in &child_folders {
            let child_old_rel = resolve_folder_rel_path(&conn, Some(child_id))?;
            let child_new_rel = choose_unique_folder_rel(
                &conn,
                &root,
                &promoted_rel,
                child_name,
                Some(child_id),
                false,
            )?;
            let src = rel_to_os_path(&root, &child_old_rel);
            let dst = rel_to_os_path(&root, &child_new_rel);
            if src.exists() {
                move_dir_with_fallback(&src, &dst)?;
            }
            child_rel_updates.push((child_id.clone(), child_old_rel, child_new_rel));
        }

        // 2. Move direct worksheets (and companion .tex/.pdf files) up to `promoted_parent`
        let mut ws_stem_updates = Vec::new();
        for (ws_id, ws_title, ws_stem_opt) in &child_worksheets {
            let current_stem = ws_stem_opt
                .clone()
                .unwrap_or_else(|| slugify_worksheet_stem(ws_title));
            let new_stem = choose_unique_stem(
                &conn,
                &root,
                promoted_parent.as_deref(),
                &promoted_rel,
                &current_stem,
                ws_id,
            )?;
            if old_os_dir.exists() {
                move_companion_file_set(&old_os_dir, &current_stem, &promoted_os_dir, &new_stem)?;
            }
            let mtime = file_mtime_ms(&promoted_os_dir.join(format!("{new_stem}.dmw.json")));
            ws_stem_updates.push((ws_id.clone(), new_stem, mtime));
        }

        // Remove the deleted folder directory if now empty
        if old_os_dir.is_dir() {
            let _ = std::fs::remove_dir(&old_os_dir);
        }

        let tx = conn.transaction()?;
        for (child_id, child_old_rel, child_new_rel) in child_rel_updates {
            tx.execute(
                "UPDATE folders SET parent_id = ?1, rel_path = ?2 WHERE id = ?3",
                params![promoted_parent, child_new_rel, child_id],
            )?;
            update_descendant_rel_paths(&tx, &child_old_rel, &child_new_rel)?;
        }
        for (ws_id, new_stem, mtime) in ws_stem_updates {
            tx.execute(
                "UPDATE worksheets SET folder_id = ?1, file_stem = ?2, file_mtime_ms = ?3 WHERE id = ?4",
                params![promoted_parent, new_stem, mtime, ws_id],
            )?;
        }
        tx.execute("DELETE FROM folders WHERE id = ?1", params![id])?;
        tx.commit()?;
        Ok(())
    }

    pub fn move_worksheet_to_folder(
        &self,
        worksheet_id: &str,
        folder_id: Option<&str>,
    ) -> StorageResult<()> {
        let conn = self.connect()?;
        if let Some(fid) = folder_id {
            let exists: Option<i64> = conn
                .query_row("SELECT 1 FROM folders WHERE id = ?1", params![fid], |row| {
                    row.get(0)
                })
                .optional()?;
            if exists.is_none() {
                return Err(StorageError::FolderNotFound(fid.to_string()));
            }
        }

        let row: Option<(Option<String>, Option<String>, String)> = conn
            .query_row(
                "SELECT folder_id, file_stem, doc_json FROM worksheets WHERE id = ?1",
                params![worksheet_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        let Some((old_folder_id, old_stem_opt, doc_json)) = row else {
            return Err(StorageError::NotFound(worksheet_id.to_string()));
        };

        let root = self.workspace_root();
        let old_rel = resolve_folder_rel_path(&conn, old_folder_id.as_deref())?;
        let new_rel = resolve_folder_rel_path(&conn, folder_id)?;
        let old_dir = rel_to_os_path(&root, &old_rel);
        let new_dir = rel_to_os_path(&root, &new_rel);

        let doc: crate::schema::WorksheetDocument = serde_json::from_str(&doc_json)?;
        let desired_stem = old_stem_opt
            .clone()
            .unwrap_or_else(|| slugify_worksheet_stem(&doc.metadata.title));
        let new_stem = choose_unique_stem(
            &conn,
            &root,
            folder_id,
            &new_rel,
            &desired_stem,
            worksheet_id,
        )?;

        if let Some(old_stem) = old_stem_opt.as_deref() {
            move_companion_file_set(&old_dir, old_stem, &new_dir, &new_stem)?;
        }
        let target_json = new_dir.join(format!("{new_stem}.dmw.json"));
        let mtime = if target_json.is_file() {
            file_mtime_ms(&target_json)
        } else {
            Some(super::fs_helpers::write_dmw_json_file(
                &new_dir, &new_stem, &doc,
            )?)
        };

        conn.execute(
            "UPDATE worksheets SET folder_id = ?1, file_stem = ?2, file_mtime_ms = ?3 WHERE id = ?4",
            params![folder_id, new_stem, mtime, worksheet_id],
        )?;

        Ok(())
    }

    /// Ensures a nested folder hierarchy (e.g. `"Calculus/Unit 1"`) exists in both
    /// the mounted workspace folder and SQLite, returning the leaf `folder_id`
    /// (or `None` if `folder_path` is empty).
    pub fn ensure_folder_path(&self, folder_path: &str) -> StorageResult<Option<String>> {
        let segments: Vec<&str> = folder_path
            .split(['/', '\\'])
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != ".")
            .collect();
        if segments.is_empty() {
            return Ok(None);
        }

        let mut current_parent: Option<String> = None;
        for seg in segments {
            let existing = self
                .list_folders()?
                .into_iter()
                .find(|f| f.parent_id == current_parent && f.name.eq_ignore_ascii_case(seg));
            match existing {
                Some(folder) => current_parent = Some(folder.id),
                None => {
                    let created = self.create_folder(seg, current_parent.as_deref())?;
                    current_parent = Some(created.id);
                }
            }
        }
        Ok(current_parent)
    }
}

fn update_descendant_rel_paths(
    conn: &Connection,
    old_prefix: &str,
    new_prefix: &str,
) -> StorageResult<()> {
    if old_prefix.is_empty() || old_prefix == new_prefix {
        return Ok(());
    }
    let prefix_slash = format!("{old_prefix}/");
    let mut stmt = conn.prepare("SELECT id, rel_path FROM folders WHERE rel_path IS NOT NULL")?;
    let rows: Vec<(String, String)> = stmt
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    for (fid, rel) in rows {
        if let Some(suffix) = rel.strip_prefix(&prefix_slash) {
            let updated = if new_prefix.is_empty() {
                suffix.to_string()
            } else {
                format!("{new_prefix}/{suffix}")
            };
            conn.execute(
                "UPDATE folders SET rel_path = ?1 WHERE id = ?2",
                params![updated, fid],
            )?;
        }
    }
    Ok(())
}
