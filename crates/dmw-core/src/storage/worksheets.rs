use std::path::PathBuf;

use chrono::Utc;
use rusqlite::{params, OptionalExtension};

use crate::schema::{Block, LayoutConfig, WorksheetDocument, WorksheetMetadata, WorksheetSummary};

use super::fs_helpers::{
    choose_unique_stem, delete_companion_file_set, move_companion_file_set, rel_to_os_path,
    resolve_folder_rel_path, slugify_worksheet_stem, write_dmw_json_file,
};
use super::{StorageError, StorageResult, WorksheetRepository};

impl WorksheetRepository {
    pub fn create(&self, doc: &WorksheetDocument) -> StorageResult<WorksheetDocument> {
        self.create_in_folder(doc, None)
    }

    pub fn create_in_folder(
        &self,
        doc: &WorksheetDocument,
        folder_id: Option<&str>,
    ) -> StorageResult<WorksheetDocument> {
        let conn = self.connect()?;
        if let Some(fid) = folder_id {
            let exists: Option<i64> = conn
                .query_row("SELECT 1 FROM folders WHERE id = ?1", params![fid], |r| {
                    r.get(0)
                })
                .optional()?;
            if exists.is_none() {
                return Err(StorageError::FolderNotFound(fid.to_string()));
            }
        }

        let root = self.workspace_root();
        let folder_rel = resolve_folder_rel_path(&conn, folder_id)?;
        let desired_stem = slugify_worksheet_stem(&doc.metadata.title);
        let stem =
            choose_unique_stem(&conn, &root, folder_id, &folder_rel, &desired_stem, &doc.id)?;
        let dir = rel_to_os_path(&root, &folder_rel);
        let mtime = write_dmw_json_file(&dir, &stem, doc)?;

        let tags_json = serde_json::to_string(&doc.metadata.tags)?;
        let doc_json = serde_json::to_string(doc)?;
        conn.execute(
            "INSERT INTO worksheets (id, title, subject, tags_json, revision, doc_json, created_at, updated_at, folder_id, file_stem, file_mtime_ms)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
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
                mtime,
            ],
        )?;
        Ok(doc.clone())
    }

    /// Returns the filesystem path for a companion file (`suffix` such as `".tex"`, `".pdf"`,
    /// `"-educator.pdf"`, `"-answers.pdf"`, or `".dmw.json"`) in the worksheet's mounted folder.
    pub fn worksheet_companion_path(&self, id: &str, suffix: &str) -> StorageResult<PathBuf> {
        let conn = self.connect()?;
        let row: Option<(Option<String>, Option<String>, String)> = conn
            .query_row(
                "SELECT folder_id, file_stem, title FROM worksheets WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        let Some((folder_id, file_stem_opt, title)) = row else {
            return Err(StorageError::NotFound(id.to_string()));
        };

        let root = self.workspace_root();
        let folder_rel = resolve_folder_rel_path(&conn, folder_id.as_deref())?;
        let stem = match file_stem_opt {
            Some(s) if !s.is_empty() => s,
            _ => {
                let desired = slugify_worksheet_stem(&title);
                let chosen = choose_unique_stem(
                    &conn,
                    &root,
                    folder_id.as_deref(),
                    &folder_rel,
                    &desired,
                    id,
                )?;
                conn.execute(
                    "UPDATE worksheets SET file_stem = ?1 WHERE id = ?2",
                    params![chosen, id],
                )?;
                chosen
            }
        };
        let dir = rel_to_os_path(&root, &folder_rel);
        std::fs::create_dir_all(&dir)?;
        Ok(dir.join(format!("{stem}{suffix}")))
    }

    pub fn get(&self, id: &str) -> StorageResult<WorksheetDocument> {
        let conn = self.connect()?;
        let doc_json: Option<String> = conn
            .query_row(
                "SELECT doc_json FROM worksheets WHERE id = ?1",
                params![id],
                |row| row.get(0),
            )
            .optional()?;

        match doc_json {
            Some(json) => Ok(serde_json::from_str(&json)?),
            None => Err(StorageError::NotFound(id.to_string())),
        }
    }

    pub fn list(
        &self,
        query: Option<&str>,
        subject: Option<&str>,
        tag: Option<&str>,
        limit: Option<usize>,
    ) -> StorageResult<Vec<WorksheetSummary>> {
        let conn = self.connect()?;
        let mut stmt =
            conn.prepare("SELECT doc_json, folder_id FROM worksheets ORDER BY updated_at DESC")?;
        let rows = stmt.query_map([], |row| {
            Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?))
        })?;

        let q_lower = query.map(|s| s.to_lowercase());
        let subj_lower = subject.map(|s| s.to_lowercase());
        let tag_lower = tag.map(|s| s.to_lowercase());

        let mut results = Vec::new();
        for row in rows {
            let (json, folder_id) = row?;
            let doc: WorksheetDocument = serde_json::from_str(&json)?;

            if let Some(q) = &q_lower {
                let hay = format!(
                    "{} {} {}",
                    doc.metadata.title.to_lowercase(),
                    doc.metadata.subject.to_lowercase(),
                    doc.metadata.tags.join(" ").to_lowercase()
                );
                if !hay.contains(q) {
                    continue;
                }
            }
            if let Some(s) = &subj_lower {
                if doc.metadata.subject.to_lowercase() != *s {
                    continue;
                }
            }
            if let Some(t) = &tag_lower {
                if !doc.metadata.tags.iter().any(|x| x.to_lowercase() == *t) {
                    continue;
                }
            }

            results.push(WorksheetSummary {
                id: doc.id,
                title: doc.metadata.title,
                subject: doc.metadata.subject,
                tags: doc.metadata.tags,
                revision: doc.revision,
                block_count: doc.blocks.len(),
                updated_at: doc.updated_at,
                folder_id,
            });

            if let Some(lim) = limit {
                if results.len() >= lim {
                    break;
                }
            }
        }

        Ok(results)
    }

    pub fn delete(&self, id: &str) -> StorageResult<()> {
        let conn = self.connect()?;
        let existing: Option<(Option<String>, Option<String>)> = conn
            .query_row(
                "SELECT folder_id, file_stem FROM worksheets WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((folder_id, file_stem)) = existing else {
            return Err(StorageError::NotFound(id.to_string()));
        };

        if let Some(stem) = file_stem.as_deref() {
            if let Ok(folder_rel) = resolve_folder_rel_path(&conn, folder_id.as_deref()) {
                let dir = rel_to_os_path(&self.workspace_root(), &folder_rel);
                delete_companion_file_set(&dir, stem);
            }
        }

        conn.execute("DELETE FROM worksheets WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn duplicate(&self, id: &str) -> StorageResult<WorksheetDocument> {
        let conn = self.connect()?;
        let row: Option<(String, Option<String>)> = conn
            .query_row(
                "SELECT doc_json, folder_id FROM worksheets WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        let Some((doc_json, folder_id)) = row else {
            return Err(StorageError::NotFound(id.to_string()));
        };
        drop(conn);

        let mut doc: WorksheetDocument = serde_json::from_str(&doc_json)?;
        let now = Utc::now();
        doc.id = format!("ws_{}", uuid::Uuid::new_v4().simple());
        doc.revision = 1;
        doc.created_at = now;
        doc.updated_at = now;
        doc.metadata.title = if doc.metadata.title.trim().is_empty() {
            "Copy".to_string()
        } else {
            format!("{} (Copy)", doc.metadata.title)
        };
        self.create_in_folder(&doc, folder_id.as_deref())
    }

    /// Atomically loads, mutates, checks `expected_revision` (if provided),
    /// increments `revision`, and persists the worksheet to SQLite and the mounted folder.
    pub fn mutate<F>(
        &self,
        id: &str,
        expected_revision: Option<i64>,
        mutator: F,
    ) -> StorageResult<WorksheetDocument>
    where
        F: FnOnce(&mut WorksheetDocument) -> StorageResult<()>,
    {
        let mut conn = self.connect()?;
        let tx = conn.transaction()?;

        let row: Option<(i64, String, Option<String>, Option<String>)> = tx
            .query_row(
                "SELECT revision, doc_json, folder_id, file_stem FROM worksheets WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()?;

        let (current_rev, doc_json, folder_id, old_stem_opt) =
            row.ok_or_else(|| StorageError::NotFound(id.to_string()))?;

        if let Some(expected) = expected_revision {
            if current_rev != expected {
                return Err(StorageError::RevisionConflict {
                    expected,
                    actual: current_rev,
                });
            }
        }

        let mut doc: WorksheetDocument = serde_json::from_str(&doc_json)?;
        let old_title = doc.metadata.title.clone();
        mutator(&mut doc)?;

        doc.revision = current_rev + 1;
        doc.updated_at = Utc::now();

        let root = self.workspace_root();
        let folder_rel = resolve_folder_rel_path(&tx, folder_id.as_deref())?;
        let dir = rel_to_os_path(&root, &folder_rel);
        let new_stem = match (&old_stem_opt, old_title == doc.metadata.title) {
            (Some(existing), true) if !existing.is_empty() => existing.clone(),
            _ => {
                let desired = slugify_worksheet_stem(&doc.metadata.title);
                choose_unique_stem(&tx, &root, folder_id.as_deref(), &folder_rel, &desired, id)?
            }
        };

        if let Some(old_stem) = old_stem_opt.as_deref() {
            if old_stem != new_stem {
                move_companion_file_set(&dir, old_stem, &dir, &new_stem)?;
            }
        }
        let mtime = write_dmw_json_file(&dir, &new_stem, &doc)?;

        let tags_json = serde_json::to_string(&doc.metadata.tags)?;
        let updated_json = serde_json::to_string(&doc)?;

        tx.execute(
            "UPDATE worksheets
             SET title = ?1, subject = ?2, tags_json = ?3, revision = ?4, doc_json = ?5, updated_at = ?6, file_stem = ?7, file_mtime_ms = ?8
             WHERE id = ?9",
            params![
                doc.metadata.title,
                doc.metadata.subject,
                tags_json,
                doc.revision,
                updated_json,
                doc.updated_at.to_rfc3339(),
                new_stem,
                mtime,
                doc.id,
            ],
        )?;
        tx.commit()?;
        Ok(doc)
    }

    pub fn update_metadata(
        &self,
        id: &str,
        expected_revision: Option<i64>,
        metadata: Option<WorksheetMetadata>,
        layout: Option<LayoutConfig>,
    ) -> StorageResult<WorksheetDocument> {
        self.mutate(id, expected_revision, |doc| {
            if let Some(m) = metadata {
                doc.metadata = m;
            }
            if let Some(l) = layout {
                doc.layout = l;
            }
            Ok(())
        })
    }

    pub fn add_blocks(
        &self,
        id: &str,
        expected_revision: Option<i64>,
        blocks: Vec<Block>,
        index: Option<usize>,
    ) -> StorageResult<WorksheetDocument> {
        self.mutate(id, expected_revision, |doc| {
            let insert_at = index.unwrap_or(doc.blocks.len()).min(doc.blocks.len());
            for (offset, block) in blocks.into_iter().enumerate() {
                doc.blocks.insert(insert_at + offset, block);
            }
            Ok(())
        })
    }

    pub fn update_block(
        &self,
        id: &str,
        expected_revision: Option<i64>,
        block_id: &str,
        new_block: Block,
    ) -> StorageResult<WorksheetDocument> {
        self.mutate(id, expected_revision, |doc| {
            let slot = doc
                .blocks
                .iter_mut()
                .find(|b| b.id() == block_id)
                .ok_or_else(|| StorageError::BlockNotFound(block_id.to_string()))?;
            *slot = new_block;
            Ok(())
        })
    }

    pub fn delete_block(
        &self,
        id: &str,
        expected_revision: Option<i64>,
        block_id: &str,
    ) -> StorageResult<WorksheetDocument> {
        self.mutate(id, expected_revision, |doc| {
            let before = doc.blocks.len();
            doc.blocks.retain(|b| b.id() != block_id);
            if doc.blocks.len() == before {
                return Err(StorageError::BlockNotFound(block_id.to_string()));
            }
            Ok(())
        })
    }

    pub fn reorder_blocks(
        &self,
        id: &str,
        expected_revision: Option<i64>,
        block_ids: &[String],
    ) -> StorageResult<WorksheetDocument> {
        self.mutate(id, expected_revision, |doc| {
            let mut reordered = Vec::with_capacity(doc.blocks.len());
            let mut remaining = std::mem::take(&mut doc.blocks);

            for bid in block_ids {
                if let Some(pos) = remaining.iter().position(|b| b.id() == bid) {
                    reordered.push(remaining.remove(pos));
                }
            }
            reordered.extend(remaining);
            doc.blocks = reordered;
            Ok(())
        })
    }
}
