use chrono::{DateTime, Utc};
use rusqlite::{params, OptionalExtension};

use crate::schema::Folder;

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
