use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{DateTime, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use thiserror::Error;

use crate::schema::{
    Block, Folder, LayoutConfig, WorksheetDocument, WorksheetMetadata, WorksheetSummary,
};

#[derive(Debug, Error)]
pub enum StorageError {
    #[error("SQLite error: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("JSON serialization error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),
    #[error("Worksheet '{0}' not found")]
    NotFound(String),
    #[error("Folder '{0}' not found")]
    FolderNotFound(String),
    #[error("Invalid folder move: {0}")]
    InvalidFolderMove(String),
    #[error("Block '{0}' not found in worksheet")]
    BlockNotFound(String),
    #[error("Revision conflict: expected {expected}, found {actual}")]
    RevisionConflict { expected: i64, actual: i64 },
}

pub type StorageResult<T> = Result<T, StorageError>;

#[derive(Debug, Clone)]
pub struct WorksheetRepository {
    db_path: PathBuf,
}

impl WorksheetRepository {
    pub fn open<P: AsRef<Path>>(db_path: P) -> StorageResult<Self> {
        let path = db_path.as_ref().to_path_buf();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let repo = Self { db_path: path };
        repo.init_schema()?;
        Ok(repo)
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    fn connect(&self) -> StorageResult<Connection> {
        let conn = Connection::open(&self.db_path)?;
        conn.busy_timeout(Duration::from_millis(5000))?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        Ok(conn)
    }

    fn init_schema(&self) -> StorageResult<()> {
        let conn = self.connect()?;
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS folders (
                id          TEXT PRIMARY KEY,
                name        TEXT NOT NULL,
                parent_id   TEXT,
                created_at  TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS worksheets (
                id          TEXT PRIMARY KEY,
                title       TEXT NOT NULL,
                subject     TEXT NOT NULL DEFAULT '',
                tags_json   TEXT NOT NULL DEFAULT '[]',
                revision    INTEGER NOT NULL DEFAULT 1,
                doc_json    TEXT NOT NULL,
                created_at  TEXT NOT NULL,
                updated_at  TEXT NOT NULL,
                folder_id   TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_worksheets_updated
                ON worksheets(updated_at DESC);",
        )?;

        let has_parent_id = {
            let mut stmt = conn.prepare("PRAGMA table_info(folders)")?;
            let mut rows = stmt.query([])?;
            let mut found = false;
            while let Some(row) = rows.next()? {
                let col_name: String = row.get(1)?;
                if col_name == "parent_id" {
                    found = true;
                    break;
                }
            }
            found
        };

        if !has_parent_id {
            conn.execute("ALTER TABLE folders ADD COLUMN parent_id TEXT", [])?;
        }

        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id)",
            [],
        )?;

        let has_folder_id = {
            let mut stmt = conn.prepare("PRAGMA table_info(worksheets)")?;
            let mut rows = stmt.query([])?;
            let mut found = false;
            while let Some(row) = rows.next()? {
                let col_name: String = row.get(1)?;
                if col_name == "folder_id" {
                    found = true;
                    break;
                }
            }
            found
        };

        if !has_folder_id {
            conn.execute("ALTER TABLE worksheets ADD COLUMN folder_id TEXT", [])?;
        }

        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_worksheets_folder ON worksheets(folder_id)",
            [],
        )?;

        Ok(())
    }

    pub fn create(&self, doc: &WorksheetDocument) -> StorageResult<WorksheetDocument> {
        let conn = self.connect()?;
        let tags_json = serde_json::to_string(&doc.metadata.tags)?;
        let doc_json = serde_json::to_string(doc)?;
        conn.execute(
            "INSERT INTO worksheets (id, title, subject, tags_json, revision, doc_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                doc.id,
                doc.metadata.title,
                doc.metadata.subject,
                tags_json,
                doc.revision,
                doc_json,
                doc.created_at.to_rfc3339(),
                doc.updated_at.to_rfc3339(),
            ],
        )?;
        Ok(doc.clone())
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
        let affected = conn.execute("DELETE FROM worksheets WHERE id = ?1", params![id])?;
        if affected == 0 {
            return Err(StorageError::NotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn duplicate(&self, id: &str) -> StorageResult<WorksheetDocument> {
        let mut doc = self.get(id)?;
        let now = Utc::now();
        doc.id = format!("ws_{}", uuid::Uuid::new_v4().simple());
        doc.revision = 1;
        doc.created_at = now;
        doc.updated_at = now;
        doc.metadata.title = format!("{} (Copy)", doc.metadata.title);
        self.create(&doc)
    }

    /// Atomically loads, mutates, checks `expected_revision` (if provided),
    /// increments `revision`, and persists the worksheet.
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

        let row: Option<(i64, String)> = tx
            .query_row(
                "SELECT revision, doc_json FROM worksheets WHERE id = ?1",
                params![id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;

        let (current_rev, doc_json) = row.ok_or_else(|| StorageError::NotFound(id.to_string()))?;

        if let Some(expected) = expected_revision {
            if current_rev != expected {
                return Err(StorageError::RevisionConflict {
                    expected,
                    actual: current_rev,
                });
            }
        }

        let mut doc: WorksheetDocument = serde_json::from_str(&doc_json)?;
        mutator(&mut doc)?;

        doc.revision = current_rev + 1;
        doc.updated_at = Utc::now();

        let tags_json = serde_json::to_string(&doc.metadata.tags)?;
        let updated_json = serde_json::to_string(&doc)?;

        tx.execute(
            "UPDATE worksheets
             SET title = ?1, subject = ?2, tags_json = ?3, revision = ?4, doc_json = ?5, updated_at = ?6
             WHERE id = ?7",
            params![
                doc.metadata.title,
                doc.metadata.subject,
                tags_json,
                doc.revision,
                updated_json,
                doc.updated_at.to_rfc3339(),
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
        let folder = Folder {
            id: format!("fld_{}", uuid::Uuid::new_v4().simple()),
            name: clean_name,
            parent_id: parent_id.map(str::to_string),
            created_at: Utc::now(),
        };
        conn.execute(
            "INSERT INTO folders (id, name, parent_id, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![
                folder.id,
                folder.name,
                folder.parent_id,
                folder.created_at.to_rfc3339()
            ],
        )?;
        Ok(folder)
    }

    pub fn rename_folder(&self, id: &str, name: &str) -> StorageResult<Folder> {
        let conn = self.connect()?;
        let clean_name = name.trim();
        let clean_name = if clean_name.is_empty() {
            "Untitled Folder".to_string()
        } else {
            clean_name.to_string()
        };

        let affected = conn.execute(
            "UPDATE folders SET name = ?1 WHERE id = ?2",
            params![clean_name, id],
        )?;
        if affected == 0 {
            return Err(StorageError::FolderNotFound(id.to_string()));
        }

        let (parent_id, created_at_str): (Option<String>, String) = conn.query_row(
            "SELECT parent_id, created_at FROM folders WHERE id = ?1",
            params![id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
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
        let conn = self.connect()?;

        let exists: Option<i64> = conn
            .query_row("SELECT 1 FROM folders WHERE id = ?1", params![id], |row| {
                row.get(0)
            })
            .optional()?;
        if exists.is_none() {
            return Err(StorageError::FolderNotFound(id.to_string()));
        }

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

            // Walk ancestors of target parent to prevent cycles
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

        conn.execute(
            "UPDATE folders SET parent_id = ?1 WHERE id = ?2",
            params![parent_id, id],
        )?;
        Ok(())
    }

    pub fn delete_folder(&self, id: &str) -> StorageResult<()> {
        let mut conn = self.connect()?;
        let tx = conn.transaction()?;

        let parent_id: Option<Option<String>> = tx
            .query_row(
                "SELECT parent_id FROM folders WHERE id = ?1",
                params![id],
                |row| row.get::<_, Option<String>>(0),
            )
            .optional()?;
        let Some(promoted_parent) = parent_id else {
            return Err(StorageError::FolderNotFound(id.to_string()));
        };

        // Promote child folders and worksheets to the deleted folder's parent (or root)
        tx.execute(
            "UPDATE folders SET parent_id = ?1 WHERE parent_id = ?2",
            params![promoted_parent, id],
        )?;
        tx.execute(
            "UPDATE worksheets SET folder_id = ?1 WHERE folder_id = ?2",
            params![promoted_parent, id],
        )?;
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

        let affected = conn.execute(
            "UPDATE worksheets SET folder_id = ?1 WHERE id = ?2",
            params![folder_id, worksheet_id],
        )?;
        if affected == 0 {
            return Err(StorageError::NotFound(worksheet_id.to_string()));
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::{QuestionBlock, SectionBlock};
    use tempfile::tempdir;

    fn make_doc(title: &str) -> WorksheetDocument {
        WorksheetDocument::new(
            WorksheetMetadata {
                title: title.to_string(),
                subtitle: None,
                subject: "Mathematics".to_string(),
                tags: vec!["algebra".to_string()],
                author: None,
                date: None,
                show_student_header: true,
                duration: None,
                instructions: None,
                header_left: None,
                header_center: None,
                header_right: None,
                footer_left: None,
                footer_center: None,
                footer_right: None,
            },
            None,
            vec![],
        )
    }

    #[test]
    fn crud_and_optimistic_concurrency() {
        let dir = tempdir().unwrap();
        let repo = WorksheetRepository::open(dir.path().join("test.db")).unwrap();

        let created = repo.create(&make_doc("Algebra Practice")).unwrap();
        assert_eq!(created.revision, 1);

        let updated = repo
            .add_blocks(
                &created.id,
                Some(1),
                vec![
                    Block::Section(SectionBlock {
                        id: "sec_1".to_string(),
                        title: "Part I".to_string(),
                        description: None,
                        page_break_before: false,
                    }),
                    Block::Question(QuestionBlock {
                        id: "q_1".to_string(),
                        prompt: "Solve $2x + 3 = 7$.".to_string(),
                        parts: vec![],
                        difficulty: None,
                        points: Some(2),
                        workspace: None,
                        fillable: true,
                        page_break_before: false,
                    }),
                ],
                None,
            )
            .unwrap();
        assert_eq!(updated.revision, 2);
        assert_eq!(updated.blocks.len(), 2);

        // Stale revision must fail
        let conflict = repo.delete_block(&created.id, Some(1), "q_1");
        assert!(matches!(
            conflict,
            Err(StorageError::RevisionConflict { .. })
        ));

        // Reorder succeeds on latest revision
        let reordered = repo
            .reorder_blocks(
                &created.id,
                Some(2),
                &["q_1".to_string(), "sec_1".to_string()],
            )
            .unwrap();
        assert_eq!(reordered.blocks[0].id(), "q_1");
        assert_eq!(reordered.revision, 3);

        // List & search
        let listed = repo.list(Some("algebra"), None, None, None).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].block_count, 2);
        assert_eq!(listed[0].folder_id, None);
    }

    #[test]
    fn folder_crud_and_worksheet_organization() {
        let dir = tempdir().unwrap();
        let repo = WorksheetRepository::open(dir.path().join("folders.db")).unwrap();

        assert!(repo.list_folders().unwrap().is_empty());

        let calc = repo.create_folder("Calculus", None).unwrap();
        let alg = repo.create_folder("Algebra", None).unwrap();
        assert!(calc.id.starts_with("fld_"));

        // Folders are returned sorted case-insensitively by name
        let folders = repo.list_folders().unwrap();
        assert_eq!(folders.len(), 2);
        assert_eq!(folders[0].name, "Algebra");
        assert_eq!(folders[1].name, "Calculus");

        // Rename folder
        let renamed = repo.rename_folder(&calc.id, "  AP Calculus  ").unwrap();
        assert_eq!(renamed.id, calc.id);
        assert_eq!(renamed.name, "AP Calculus");

        // Create worksheets and move one into the folder
        let ws1 = repo.create(&make_doc("Derivatives")).unwrap();
        let ws2 = repo.create(&make_doc("Integrals")).unwrap();

        repo.move_worksheet_to_folder(&ws1.id, Some(&calc.id))
            .unwrap();
        repo.move_worksheet_to_folder(&ws2.id, Some(&alg.id))
            .unwrap();

        let summaries = repo.list(None, None, None, None).unwrap();
        let s1 = summaries.iter().find(|s| s.id == ws1.id).unwrap();
        let s2 = summaries.iter().find(|s| s.id == ws2.id).unwrap();
        assert_eq!(s1.folder_id.as_deref(), Some(calc.id.as_str()));
        assert_eq!(s2.folder_id.as_deref(), Some(alg.id.as_str()));

        // Move worksheet back to root
        repo.move_worksheet_to_folder(&ws2.id, None).unwrap();
        let summaries = repo.list(None, None, None, None).unwrap();
        let s2 = summaries.iter().find(|s| s.id == ws2.id).unwrap();
        assert_eq!(s2.folder_id, None);

        // Moving to a nonexistent folder returns FolderNotFound
        let missing_folder = repo.move_worksheet_to_folder(&ws1.id, Some("fld_missing"));
        assert!(matches!(
            missing_folder,
            Err(StorageError::FolderNotFound(_))
        ));

        // Deleting a non-empty folder safely returns its worksheets to root without deleting them
        repo.delete_folder(&calc.id).unwrap();
        assert_eq!(repo.list_folders().unwrap().len(), 1);

        let summaries = repo.list(None, None, None, None).unwrap();
        assert_eq!(summaries.len(), 2);
        let s1 = summaries.iter().find(|s| s.id == ws1.id).unwrap();
        assert_eq!(s1.folder_id, None);

        // Deleting an already-deleted folder returns FolderNotFound
        assert!(matches!(
            repo.delete_folder(&calc.id),
            Err(StorageError::FolderNotFound(_))
        ));
    }

    #[test]
    fn migrates_existing_worksheets_table_without_folder_id() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("legacy.db");

        // Simulate a pre-folder database without the folder_id column
        {
            let conn = Connection::open(&db_path).unwrap();
            conn.execute_batch(
                "CREATE TABLE worksheets (
                    id          TEXT PRIMARY KEY,
                    title       TEXT NOT NULL,
                    subject     TEXT NOT NULL DEFAULT '',
                    tags_json   TEXT NOT NULL DEFAULT '[]',
                    revision    INTEGER NOT NULL DEFAULT 1,
                    doc_json    TEXT NOT NULL,
                    created_at  TEXT NOT NULL,
                    updated_at  TEXT NOT NULL
                );",
            )
            .unwrap();
        }

        let repo = WorksheetRepository::open(&db_path).unwrap();
        let folder = repo.create_folder("Migrated Folder", None).unwrap();
        let ws = repo.create(&make_doc("Legacy Worksheet")).unwrap();
        repo.move_worksheet_to_folder(&ws.id, Some(&folder.id))
            .unwrap();

        let listed = repo.list(None, None, None, None).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].folder_id.as_deref(), Some(folder.id.as_str()));
    }

    #[test]
    fn nested_folders_cycle_prevention_and_promotion() {
        let dir = tempdir().unwrap();
        let repo = WorksheetRepository::open(dir.path().join("nested.db")).unwrap();

        let root = repo.create_folder("Math", None).unwrap();
        let child = repo.create_folder("Calculus", Some(&root.id)).unwrap();
        let grandchild = repo.create_folder("Integration", Some(&child.id)).unwrap();
        assert_eq!(child.parent_id.as_deref(), Some(root.id.as_str()));
        assert_eq!(grandchild.parent_id.as_deref(), Some(child.id.as_str()));

        // Cycle prevention: cannot move root into itself or into grandchild
        assert!(matches!(
            repo.move_folder(&root.id, Some(&root.id)),
            Err(StorageError::InvalidFolderMove(_))
        ));
        assert!(matches!(
            repo.move_folder(&root.id, Some(&grandchild.id)),
            Err(StorageError::InvalidFolderMove(_))
        ));

        // Moving grandchild to root works
        repo.move_folder(&grandchild.id, None).unwrap();
        let folders = repo.list_folders().unwrap();
        let gc = folders.iter().find(|f| f.id == grandchild.id).unwrap();
        assert_eq!(gc.parent_id, None);

        // Nest grandchild back under child, attach a worksheet to child, then delete child
        repo.move_folder(&grandchild.id, Some(&child.id)).unwrap();
        let ws = repo.create(&make_doc("IBP Drill")).unwrap();
        repo.move_worksheet_to_folder(&ws.id, Some(&child.id))
            .unwrap();

        repo.delete_folder(&child.id).unwrap();

        // Both grandchild folder and worksheet are promoted to `root`
        let folders = repo.list_folders().unwrap();
        let gc = folders.iter().find(|f| f.id == grandchild.id).unwrap();
        assert_eq!(gc.parent_id.as_deref(), Some(root.id.as_str()));
        let summaries = repo.list(None, None, None, None).unwrap();
        let s = summaries.iter().find(|x| x.id == ws.id).unwrap();
        assert_eq!(s.folder_id.as_deref(), Some(root.id.as_str()));
    }
}
