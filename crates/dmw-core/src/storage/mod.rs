mod folders;
mod library;
mod worksheets;

pub use library::prepare_library_block_for_insert;

use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::Connection;
use thiserror::Error;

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
    #[error("Library block '{0}' not found")]
    LibraryBlockNotFound(String),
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

    pub(super) fn connect(&self) -> StorageResult<Connection> {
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
                ON worksheets(updated_at DESC);
            CREATE TABLE IF NOT EXISTS library_blocks (
                id                  TEXT PRIMARY KEY,
                title               TEXT NOT NULL,
                subject             TEXT NOT NULL DEFAULT '',
                tags_json           TEXT NOT NULL DEFAULT '[]',
                block_type          TEXT NOT NULL,
                block_json          TEXT NOT NULL,
                source_worksheet_id TEXT,
                created_at          TEXT NOT NULL,
                updated_at          TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_library_blocks_updated
                ON library_blocks(updated_at DESC);",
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
}
