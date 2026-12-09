use std::collections::HashMap;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection};
use uuid::Uuid;

use crate::schema::WorksheetDocument;

use super::fs_helpers::{
    choose_unique_folder_rel, choose_unique_stem, file_mtime_ms, rel_to_os_path,
    resolve_folder_rel_path, slugify_worksheet_stem, write_dmw_json_file,
};
use super::StorageResult;

#[derive(Debug)]
pub(super) struct DiskWorksheetFile {
    pub(super) dir_rel: String,
    pub(super) stem: String,
    pub(super) full_path: PathBuf,
    pub(super) mtime_ms: Option<i64>,
}

#[derive(Debug, Clone)]
pub(super) struct DbWorksheetRow {
    pub(super) id: String,
    pub(super) folder_id: Option<String>,
    pub(super) dir_rel: String,
    pub(super) file_stem: String,
    pub(super) file_mtime_ms: Option<i64>,
    pub(super) revision: i64,
    pub(super) doc_json: String,
}

struct RawDbWorksheetRow {
    id: String,
    folder_id: Option<String>,
    file_stem: String,
    file_mtime_ms: Option<i64>,
    revision: i64,
    doc_json: String,
}

pub(super) fn hydrate_legacy_db_items(conn: &Connection, root: &Path) -> StorageResult<usize> {
    let legacy_folders: Vec<(String, String, Option<String>)> = {
        let mut stmt =
            conn.prepare("SELECT id, name, parent_id FROM folders WHERE rel_path IS NULL")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    for (fid, name, parent_id) in legacy_folders {
        let parent_rel = resolve_folder_rel_path(conn, parent_id.as_deref())?;
        let rel = choose_unique_folder_rel(conn, root, &parent_rel, &name, Some(&fid), true)?;
        std::fs::create_dir_all(rel_to_os_path(root, &rel))?;
        conn.execute(
            "UPDATE folders SET rel_path = ?1 WHERE id = ?2",
            params![rel, fid],
        )?;
    }

    let legacy_ws: Vec<(String, Option<String>, String)> = {
        let mut stmt =
            conn.prepare("SELECT id, folder_id, doc_json FROM worksheets WHERE file_stem IS NULL")?;
        let rows = stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?;
        rows.collect::<Result<Vec<_>, _>>()?
    };
    let mut exported = 0usize;
    for (ws_id, folder_id, doc_json) in legacy_ws {
        let doc: WorksheetDocument = serde_json::from_str(&doc_json)?;
        let folder_rel = resolve_folder_rel_path(conn, folder_id.as_deref())?;
        let desired = slugify_worksheet_stem(&doc.metadata.title);
        let stem = choose_unique_stem(
            conn,
            root,
            folder_id.as_deref(),
            &folder_rel,
            &desired,
            &ws_id,
        )?;
        let dir = rel_to_os_path(root, &folder_rel);
        let mtime = write_dmw_json_file(&dir, &stem, &doc)?;
        conn.execute(
            "UPDATE worksheets SET file_stem = ?1, file_mtime_ms = ?2 WHERE id = ?3",
            params![stem, mtime, ws_id],
        )?;
        exported += 1;
    }
    Ok(exported)
}

pub(super) fn scan_workspace_tree(
    root: &Path,
    rel_dir: &str,
    dirs_out: &mut Vec<(String, String, Option<String>)>,
    files_out: &mut Vec<DiskWorksheetFile>,
) -> std::io::Result<()> {
    let dir_path = rel_to_os_path(root, rel_dir);
    let Ok(entries) = std::fs::read_dir(&dir_path) else {
        return Ok(());
    };
    let mut sorted: Vec<_> = entries.flatten().collect();
    sorted.sort_by_key(|e| e.file_name());

    for entry in sorted {
        let name_os = entry.file_name();
        let name = name_os.to_string_lossy().to_string();
        if name.starts_with('.') || name == "node_modules" {
            continue;
        }
        let path = entry.path();
        if path.is_dir() {
            let child_rel = if rel_dir.is_empty() {
                name.clone()
            } else {
                format!("{rel_dir}/{name}")
            };
            let parent_rel = if rel_dir.is_empty() {
                None
            } else {
                Some(rel_dir.to_string())
            };
            dirs_out.push((child_rel.clone(), name, parent_rel));
            scan_workspace_tree(root, &child_rel, dirs_out, files_out)?;
        } else if path.is_file() && name.to_ascii_lowercase().ends_with(".dmw.json") {
            let stem = name[..name.len() - ".dmw.json".len()].to_string();
            if stem.trim().is_empty() {
                continue;
            }
            let mtime_ms = file_mtime_ms(&path);
            files_out.push(DiskWorksheetFile {
                dir_rel: rel_dir.to_string(),
                stem,
                full_path: path,
                mtime_ms,
            });
        }
    }
    Ok(())
}

pub(super) fn load_folder_rel_map(conn: &Connection) -> StorageResult<HashMap<String, String>> {
    let mut stmt = conn.prepare("SELECT id, rel_path FROM folders WHERE rel_path IS NOT NULL")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut map = HashMap::new();
    for row in rows {
        let (id, rel) = row?;
        map.insert(rel.to_lowercase(), id);
    }
    Ok(map)
}

pub(super) fn load_db_worksheets(conn: &Connection) -> StorageResult<Vec<DbWorksheetRow>> {
    let mut stmt = conn.prepare(
        "SELECT id, folder_id, file_stem, file_mtime_ms, revision, doc_json
         FROM worksheets WHERE file_stem IS NOT NULL",
    )?;
    let raw_rows: Vec<RawDbWorksheetRow> = stmt
        .query_map([], |r| {
            Ok(RawDbWorksheetRow {
                id: r.get(0)?,
                folder_id: r.get(1)?,
                file_stem: r.get(2)?,
                file_mtime_ms: r.get(3)?,
                revision: r.get(4)?,
                doc_json: r.get(5)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let mut out = Vec::with_capacity(raw_rows.len());
    for raw in raw_rows {
        let dir_rel = resolve_folder_rel_path(conn, raw.folder_id.as_deref()).unwrap_or_default();
        out.push(DbWorksheetRow {
            id: raw.id,
            folder_id: raw.folder_id,
            dir_rel,
            file_stem: raw.file_stem,
            file_mtime_ms: raw.file_mtime_ms,
            revision: raw.revision,
            doc_json: raw.doc_json,
        });
    }
    Ok(out)
}

pub(super) fn docs_semantically_differ(old_json: &str, disk_doc: &WorksheetDocument) -> bool {
    let Ok(old_doc) = serde_json::from_str::<WorksheetDocument>(old_json) else {
        return true;
    };
    old_doc.metadata != disk_doc.metadata
        || old_doc.layout != disk_doc.layout
        || old_doc.blocks != disk_doc.blocks
}

pub(super) fn upsert_worksheet_row(
    conn: &Connection,
    doc: &WorksheetDocument,
    folder_id: Option<&str>,
    stem: &str,
    mtime_ms: Option<i64>,
) -> StorageResult<()> {
    let tags_json = serde_json::to_string(&doc.metadata.tags)?;
    let doc_json = serde_json::to_string(doc)?;
    conn.execute(
        "INSERT INTO worksheets (id, title, subject, tags_json, revision, doc_json, created_at, updated_at, folder_id, file_stem, file_mtime_ms)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            subject = excluded.subject,
            tags_json = excluded.tags_json,
            revision = excluded.revision,
            doc_json = excluded.doc_json,
            updated_at = excluded.updated_at,
            folder_id = excluded.folder_id,
            file_stem = excluded.file_stem,
            file_mtime_ms = excluded.file_mtime_ms",
        params![
            doc.id,
            doc.metadata.title,
            doc.metadata.subject,
            tags_json,
            doc.revision,
            doc_json,
            doc.created_at.to_rfc3339(),
            doc.updated_at.to_rfc3339(),
            folder_id,
            stem,
            mtime_ms,
        ],
    )?;
    Ok(())
}

pub(super) fn choose_free_disk_stem(dir: &Path, desired: &str, doc_id: &str) -> String {
    for i in 1..1000usize {
        let candidate = if i == 1 {
            desired.to_string()
        } else {
            format!("{desired}-{i}")
        };
        let path = dir.join(format!("{candidate}.dmw.json"));
        if !path.is_file() {
            return candidate;
        }
        let same_id = std::fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<WorksheetDocument>(&raw).ok())
            .is_some_and(|d| d.id == doc_id);
        if same_id {
            return candidate;
        }
    }
    format!("{desired}-{}", &Uuid::new_v4().simple().to_string()[..6])
}
