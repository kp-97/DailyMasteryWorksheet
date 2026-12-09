use std::collections::HashSet;

use chrono::{DateTime, Utc};
use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::assets::copy_worksheet_asset;
use crate::schema::{Block, DiagramKind, LibraryBlock};

use super::{StorageError, StorageResult, WorksheetRepository};

impl WorksheetRepository {
    pub fn save_library_block(
        &self,
        title: &str,
        subject: &str,
        tags: Vec<String>,
        block: Block,
        source_worksheet_id: Option<String>,
    ) -> StorageResult<LibraryBlock> {
        let now = Utc::now();
        let id = format!("lib_{}", Uuid::new_v4().simple());
        let block_type = block.kind_name().to_string();
        let clean_title = if title.trim().is_empty() {
            format!("Saved {}", block_type)
        } else {
            title.trim().to_string()
        };
        let clean_subject = subject.trim().to_string();
        let clean_tags: Vec<String> = tags
            .into_iter()
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty())
            .collect();

        let item = LibraryBlock {
            id: id.clone(),
            title: clean_title,
            subject: clean_subject,
            tags: clean_tags,
            block_type,
            block,
            source_worksheet_id,
            created_at: now,
            updated_at: now,
        };

        let tags_json = serde_json::to_string(&item.tags)?;
        let block_json = serde_json::to_string(&item.block)?;
        let conn = self.connect()?;
        conn.execute(
            "INSERT INTO library_blocks (id, title, subject, tags_json, block_type, block_json, source_worksheet_id, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                item.id,
                item.title,
                item.subject,
                tags_json,
                item.block_type,
                block_json,
                item.source_worksheet_id,
                item.created_at.to_rfc3339(),
                item.updated_at.to_rfc3339(),
            ],
        )?;
        Ok(item)
    }

    pub fn list_library_blocks(
        &self,
        query: Option<&str>,
        subject: Option<&str>,
        block_type: Option<&str>,
    ) -> StorageResult<Vec<LibraryBlock>> {
        let conn = self.connect()?;
        let mut stmt = conn.prepare(
            "SELECT id, title, subject, tags_json, block_type, block_json, source_worksheet_id, created_at, updated_at
             FROM library_blocks
             ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, String>(2)?,
                row.get::<_, String>(3)?,
                row.get::<_, String>(4)?,
                row.get::<_, String>(5)?,
                row.get::<_, Option<String>>(6)?,
                row.get::<_, String>(7)?,
                row.get::<_, String>(8)?,
            ))
        })?;

        let q_lower = query
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty());
        let subj_lower = subject
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty());
        let type_lower = block_type
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty());

        let mut out = Vec::new();
        for row in rows {
            let (
                id,
                title,
                subj,
                tags_json,
                btype,
                block_json,
                source_worksheet_id,
                created_raw,
                updated_raw,
            ) = row?;

            if let Some(ref s) = subj_lower {
                if subj.to_lowercase() != *s {
                    continue;
                }
            }
            if let Some(ref t) = type_lower {
                if btype.to_lowercase() != *t {
                    continue;
                }
            }

            let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
            let block: Block = serde_json::from_str(&block_json)?;

            if let Some(ref q) = q_lower {
                let hay = format!(
                    "{} {} {} {}",
                    title.to_lowercase(),
                    subj.to_lowercase(),
                    tags.join(" ").to_lowercase(),
                    block_json.to_lowercase()
                );
                if !hay.contains(q) {
                    continue;
                }
            }

            let created_at = DateTime::parse_from_rfc3339(&created_raw)
                .map(|dt| dt.with_timezone(&Utc))
                .unwrap_or_else(|_| Utc::now());
            let updated_at = DateTime::parse_from_rfc3339(&updated_raw)
                .map(|dt| dt.with_timezone(&Utc))
                .unwrap_or(created_at);

            out.push(LibraryBlock {
                id,
                title,
                subject: subj,
                tags,
                block_type: btype,
                block,
                source_worksheet_id,
                created_at,
                updated_at,
            });
        }
        Ok(out)
    }

    pub fn get_library_block(&self, id: &str) -> StorageResult<LibraryBlock> {
        let conn = self.connect()?;
        let row = conn
            .query_row(
                "SELECT id, title, subject, tags_json, block_type, block_json, source_worksheet_id, created_at, updated_at
                 FROM library_blocks WHERE id = ?1",
                params![id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, String>(4)?,
                        row.get::<_, String>(5)?,
                        row.get::<_, Option<String>>(6)?,
                        row.get::<_, String>(7)?,
                        row.get::<_, String>(8)?,
                    ))
                },
            )
            .optional()?;

        let Some((
            id,
            title,
            subject,
            tags_json,
            block_type,
            block_json,
            source_worksheet_id,
            created_raw,
            updated_raw,
        )) = row
        else {
            return Err(StorageError::LibraryBlockNotFound(id.to_string()));
        };

        let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
        let block: Block = serde_json::from_str(&block_json)?;
        let created_at = DateTime::parse_from_rfc3339(&created_raw)
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or_else(|_| Utc::now());
        let updated_at = DateTime::parse_from_rfc3339(&updated_raw)
            .map(|dt| dt.with_timezone(&Utc))
            .unwrap_or(created_at);

        Ok(LibraryBlock {
            id,
            title,
            subject,
            tags,
            block_type,
            block,
            source_worksheet_id,
            created_at,
            updated_at,
        })
    }

    pub fn delete_library_block(&self, id: &str) -> StorageResult<()> {
        let conn = self.connect()?;
        let affected = conn.execute("DELETE FROM library_blocks WHERE id = ?1", params![id])?;
        if affected == 0 {
            return Err(StorageError::LibraryBlockNotFound(id.to_string()));
        }
        Ok(())
    }
}

/// Prepares a saved `LibraryBlock` for insertion into `target_worksheet_id`:
/// - Assigns a fresh unique `block_id` that does not collide with `existing_block_ids`.
/// - Copies any local image/SVG assets referenced by the block from its original
///   worksheet into `target_worksheet_id`'s asset directory.
pub fn prepare_library_block_for_insert(
    item: &LibraryBlock,
    target_worksheet_id: &str,
    existing_block_ids: &[String],
) -> Block {
    let existing: HashSet<&str> = existing_block_ids.iter().map(String::as_str).collect();
    let prefix = match item.block {
        Block::Section(_) => "sec",
        Block::Definition(_) => "def",
        Block::Explanation(_) => "exp",
        Block::Question(_) => "q",
        Block::Answer(_) => "ans",
        Block::Diagram(_) => "diag",
    };

    let mut fresh_id = None;
    for i in 1..1000 {
        let candidate = format!("{prefix}_{i:02}");
        if !existing.contains(candidate.as_str()) {
            fresh_id = Some(candidate);
            break;
        }
    }
    let fresh_id = fresh_id
        .unwrap_or_else(|| format!("{prefix}_{}", &Uuid::new_v4().simple().to_string()[..6]));

    let mut cloned = item.block.clone();
    cloned.set_id(fresh_id);

    if let Some(src_ws) = item.source_worksheet_id.as_deref() {
        if src_ws != target_worksheet_id {
            if let Block::Diagram(ref mut dg) = cloned {
                if dg.kind != DiagramKind::Tikz {
                    if let Ok(Some(new_name)) =
                        copy_worksheet_asset(src_ws, target_worksheet_id, &dg.source)
                    {
                        dg.source = new_name;
                    }
                }
            }
            if let Some(diagrams) = cloned.embedded_diagrams_mut() {
                for ed in diagrams.iter_mut() {
                    if ed.kind != DiagramKind::Tikz {
                        if let Ok(Some(new_name)) =
                            copy_worksheet_asset(src_ws, target_worksheet_id, &ed.source)
                        {
                            ed.source = new_name;
                        }
                    }
                }
            }
        }
    }

    cloned
}
