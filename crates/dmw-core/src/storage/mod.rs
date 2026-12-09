mod folders;
pub mod fs_helpers;
mod library;
mod worksheets;
mod workspace_scan;
mod workspace_sync;

pub use fs_helpers::{slugify_worksheet_stem, COMPANION_SUFFIXES};
pub use library::prepare_library_block_for_insert;
pub use workspace_sync::{WorkspaceInfo, WorkspaceSyncReport};

use std::path::{Path, PathBuf};
use std::time::Duration;

use rusqlite::Connection;
use thiserror::Error;

use crate::paths::app_data_dir;
use crate::settings::load_settings_from;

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
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let repo = Self { db_path: path };
        repo.init_schema()?;
        Ok(repo)
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    /// Base data directory associated with this repository (`db_path.parent()`).
    pub fn data_dir(&self) -> PathBuf {
        self.db_path
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .map(Path::to_path_buf)
            .unwrap_or_else(app_data_dir)
    }

    /// Path to `settings.json` associated with this repository.
    pub fn settings_path(&self) -> PathBuf {
        self.data_dir().join("settings.json")
    }

    /// Default workspace directory (`<data_dir>/workspace`) when no custom folder is mounted.
    pub fn default_workspace_root(&self) -> PathBuf {
        self.data_dir().join("workspace")
    }

    /// Active mounted workspace root directory (configured `workspace_dir` or `<data_dir>/workspace`).
    pub fn workspace_root(&self) -> PathBuf {
        let settings = load_settings_from(&self.settings_path());
        settings
            .workspace_dir
            .map(PathBuf::from)
            .unwrap_or_else(|| self.default_workspace_root())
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
                created_at  TEXT NOT NULL,
                rel_path    TEXT
            );
            CREATE TABLE IF NOT EXISTS worksheets (
                id            TEXT PRIMARY KEY,
                title         TEXT NOT NULL,
                subject       TEXT NOT NULL DEFAULT '',
                tags_json     TEXT NOT NULL DEFAULT '[]',
                revision      INTEGER NOT NULL DEFAULT 1,
                doc_json      TEXT NOT NULL,
                created_at    TEXT NOT NULL,
                updated_at    TEXT NOT NULL,
                folder_id     TEXT,
                file_stem     TEXT,
                file_mtime_ms INTEGER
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

        ensure_column(&conn, "folders", "parent_id", "TEXT")?;
        ensure_column(&conn, "folders", "rel_path", "TEXT")?;
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id)",
            [],
        )?;

        ensure_column(&conn, "worksheets", "folder_id", "TEXT")?;
        ensure_column(&conn, "worksheets", "file_stem", "TEXT")?;
        ensure_column(&conn, "worksheets", "file_mtime_ms", "INTEGER")?;
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_worksheets_folder ON worksheets(folder_id)",
            [],
        )?;

        Ok(())
    }
}

fn ensure_column(
    conn: &Connection,
    table: &str,
    column: &str,
    col_type: &str,
) -> StorageResult<()> {
    let exists = {
        let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
        let mut rows = stmt.query([])?;
        let mut found = false;
        while let Some(row) = rows.next()? {
            let col_name: String = row.get(1)?;
            if col_name == column {
                found = true;
                break;
            }
        }
        found
    };
    if !exists {
        conn.execute(
            &format!("ALTER TABLE {table} ADD COLUMN {column} {col_type}"),
            [],
        )?;
    }
    Ok(())
}
