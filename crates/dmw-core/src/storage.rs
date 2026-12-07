use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use thiserror::Error;

use crate::schema::{Block, LayoutConfig, WorksheetDocument, WorksheetMetadata, WorksheetSummary};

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
            "CREATE TABLE IF NOT EXISTS worksheets (
                id          TEXT PRIMARY KEY,
                title       TEXT NOT NULL,
                subject     TEXT NOT NULL DEFAULT '',
                tags_json   TEXT NOT NULL DEFAULT '[]',
                revision    INTEGER NOT NULL DEFAULT 1,
                doc_json    TEXT NOT NULL,
                created_at  TEXT NOT NULL,
                updated_at  TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_worksheets_updated
                ON worksheets(updated_at DESC);",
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
        let mut stmt = conn.prepare("SELECT doc_json FROM worksheets ORDER BY updated_at DESC")?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;

        let q_lower = query.map(|s| s.to_lowercase());
        let subj_lower = subject.map(|s| s.to_lowercase());
        let tag_lower = tag.map(|s| s.to_lowercase());

        let mut results = Vec::new();
        for row in rows {
            let json = row?;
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
    }
}
