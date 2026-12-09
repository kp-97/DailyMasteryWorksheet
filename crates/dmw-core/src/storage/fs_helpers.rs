use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use rusqlite::{params, Connection};

use crate::schema::WorksheetDocument;

use super::StorageResult;

/// All file suffixes belonging to a single worksheet's linked file set `<stem><suffix>`.
pub const COMPANION_SUFFIXES: &[&str] = &[
    ".dmw.json",
    ".tex",
    ".pdf",
    "-answer-key.pdf",
    "-educator.pdf",
    "-answers.pdf",
];

/// Converts a normalized forward-slash relative path (e.g. `"Calculus/Unit 1"` or `""`)
/// into an OS path rooted at `workspace_root`.
pub fn rel_to_os_path(workspace_root: &Path, rel_path: &str) -> PathBuf {
    rel_path
        .split('/')
        .filter(|seg| !seg.is_empty())
        .fold(workspace_root.to_path_buf(), |acc, seg| acc.join(seg))
}

/// Sanitizes a user-facing folder name into a safe single OS directory segment.
pub fn sanitize_folder_segment(name: &str) -> String {
    let mut cleaned: String = name
        .trim()
        .chars()
        .map(|ch| {
            if ch.is_control() || matches!(ch, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
            {
                '-'
            } else {
                ch
            }
        })
        .collect();

    cleaned = cleaned.trim().trim_end_matches(['.', ' ']).to_string();
    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        return "New Folder".to_string();
    }

    let upper = cleaned.to_ascii_uppercase();
    let reserved = matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    );
    if reserved {
        format!("{cleaned}_folder")
    } else {
        cleaned
    }
}

/// Converts a worksheet title into a clean, readable `<slug>` file stem.
pub fn slugify_worksheet_stem(title: &str) -> String {
    let mut slug = String::new();
    let mut prev_dash = false;
    for ch in title.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if ch.is_alphanumeric() {
            for lower in ch.to_lowercase() {
                slug.push(lower);
            }
            prev_dash = false;
        } else if !prev_dash && !slug.is_empty() {
            slug.push('-');
            prev_dash = true;
        }
    }
    let trimmed = slug.trim_matches('-');
    let truncated: String = trimmed.chars().take(64).collect();
    let final_slug = truncated.trim_end_matches('-');
    if final_slug.is_empty() {
        "untitled-worksheet".to_string()
    } else {
        final_slug.to_string()
    }
}

/// Returns a file's last-modified timestamp in milliseconds since UNIX_EPOCH.
pub fn file_mtime_ms(path: &Path) -> Option<i64> {
    let meta = std::fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?;
    let dur = modified.duration_since(UNIX_EPOCH).ok()?;
    i64::try_from(dur.as_millis()).ok()
}

/// Writes `<stem>.dmw.json` inside `dir` (creating `dir` if needed) and returns its mtime in ms.
pub fn write_dmw_json_file(
    dir: &Path,
    stem: &str,
    doc: &WorksheetDocument,
) -> std::io::Result<i64> {
    std::fs::create_dir_all(dir)?;
    let path = dir.join(format!("{stem}.dmw.json"));
    let json = serde_json::to_string_pretty(doc).map_err(std::io::Error::other)?;
    std::fs::write(&path, json)?;
    Ok(file_mtime_ms(&path).unwrap_or(0))
}

/// Moves or renames all existing files in a worksheet's companion file set (`<stem>.dmw.json`,
/// `<stem>.tex`, `<stem>.pdf`, etc.) from `(old_dir, old_stem)` to `(new_dir, new_stem)`.
pub fn move_companion_file_set(
    old_dir: &Path,
    old_stem: &str,
    new_dir: &Path,
    new_stem: &str,
) -> std::io::Result<()> {
    if old_dir == new_dir && old_stem == new_stem {
        return Ok(());
    }
    std::fs::create_dir_all(new_dir)?;
    for suffix in COMPANION_SUFFIXES {
        let src = old_dir.join(format!("{old_stem}{suffix}"));
        if !src.is_file() {
            continue;
        }
        let dst = new_dir.join(format!("{new_stem}{suffix}"));
        move_file_with_fallback(&src, &dst)?;
    }
    Ok(())
}

/// Copies all existing files in a worksheet's companion file set to `(dst_dir, dst_stem)`.
pub fn copy_companion_file_set(
    src_dir: &Path,
    src_stem: &str,
    dst_dir: &Path,
    dst_stem: &str,
) -> std::io::Result<()> {
    std::fs::create_dir_all(dst_dir)?;
    for suffix in COMPANION_SUFFIXES {
        let src = src_dir.join(format!("{src_stem}{suffix}"));
        if src.is_file() {
            let dst = dst_dir.join(format!("{dst_stem}{suffix}"));
            std::fs::copy(&src, &dst)?;
        }
    }
    Ok(())
}

/// Deletes all existing files in a worksheet's companion file set.
pub fn delete_companion_file_set(dir: &Path, stem: &str) {
    for suffix in COMPANION_SUFFIXES {
        let path = dir.join(format!("{stem}{suffix}"));
        if path.is_file() {
            let _ = std::fs::remove_file(path);
        }
    }
}

/// Moves a directory tree, falling back to recursive copy + remove across volumes.
pub fn move_dir_with_fallback(src: &Path, dst: &Path) -> std::io::Result<()> {
    if !src.exists() || src == dst {
        return Ok(());
    }
    if let Some(parent) = dst.parent() {
        std::fs::create_dir_all(parent)?;
    }
    match std::fs::rename(src, dst) {
        Ok(()) => Ok(()),
        Err(_) => {
            copy_dir_recursive(src, dst)?;
            std::fs::remove_dir_all(src)
        }
    }
}

fn move_file_with_fallback(src: &Path, dst: &Path) -> std::io::Result<()> {
    if src == dst {
        return Ok(());
    }
    match std::fs::rename(src, dst) {
        Ok(()) => Ok(()),
        Err(_) => {
            std::fs::copy(src, dst)?;
            std::fs::remove_file(src)
        }
    }
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        let path = entry.path();
        let target = dst.join(entry.file_name());
        if path.is_dir() {
            copy_dir_recursive(&path, &target)?;
        } else if path.is_file() {
            std::fs::copy(&path, &target)?;
        }
    }
    Ok(())
}

/// Resolves the normalized relative path of `folder_id` (or `""` for root).
pub(super) fn resolve_folder_rel_path(
    conn: &Connection,
    folder_id: Option<&str>,
) -> StorageResult<String> {
    let Some(fid) = folder_id else {
        return Ok(String::new());
    };
    let mut segments = Vec::new();
    let mut cursor = Some(fid.to_string());
    while let Some(curr) = cursor {
        let (name, parent_id, rel_path): (String, Option<String>, Option<String>) = conn
            .query_row(
                "SELECT name, parent_id, rel_path FROM folders WHERE id = ?1",
                params![curr],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?;
        if let Some(rel) = rel_path.filter(|s| !s.is_empty()) {
            if segments.is_empty() {
                return Ok(rel);
            }
            segments.push(rel);
            break;
        }
        segments.push(sanitize_folder_segment(&name));
        cursor = parent_id;
    }
    segments.reverse();
    Ok(segments.join("/"))
}

/// Chooses a collision-free `rel_path` for a folder under `parent_rel`.
pub(super) fn choose_unique_folder_rel(
    conn: &Connection,
    workspace_root: &Path,
    parent_rel: &str,
    desired_name: &str,
    exclude_folder_id: Option<&str>,
    allow_existing_disk_dir: bool,
) -> StorageResult<String> {
    let base_seg = sanitize_folder_segment(desired_name);
    let mut stmt = conn.prepare("SELECT id, rel_path FROM folders WHERE rel_path IS NOT NULL")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut taken_lower = Vec::new();
    for row in rows {
        let (id, rel) = row?;
        if exclude_folder_id == Some(id.as_str()) {
            continue;
        }
        taken_lower.push(rel.to_lowercase());
    }

    for suffix_num in 1..1000usize {
        let seg = if suffix_num == 1 {
            base_seg.clone()
        } else {
            format!("{base_seg} ({suffix_num})")
        };
        let candidate = if parent_rel.is_empty() {
            seg
        } else {
            format!("{parent_rel}/{seg}")
        };
        let lower = candidate.to_lowercase();
        if taken_lower.contains(&lower) {
            continue;
        }
        if !allow_existing_disk_dir && rel_to_os_path(workspace_root, &candidate).exists() {
            continue;
        }
        return Ok(candidate);
    }

    let fallback = format!(
        "{base_seg}-{}",
        &uuid::Uuid::new_v4().simple().to_string()[..6]
    );
    Ok(if parent_rel.is_empty() {
        fallback
    } else {
        format!("{parent_rel}/{fallback}")
    })
}

/// Chooses a collision-free `<stem>` inside `folder_id` / `folder_rel` for `worksheet_id`.
pub(super) fn choose_unique_stem(
    conn: &Connection,
    workspace_root: &Path,
    folder_id: Option<&str>,
    folder_rel: &str,
    desired_stem: &str,
    exclude_ws_id: &str,
) -> StorageResult<String> {
    let mut taken_lower = Vec::new();
    if let Some(fid) = folder_id {
        let mut stmt = conn.prepare(
            "SELECT id, file_stem FROM worksheets WHERE folder_id = ?1 AND file_stem IS NOT NULL",
        )?;
        let rows = stmt.query_map(params![fid], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?;
        for row in rows {
            let (id, stem) = row?;
            if id != exclude_ws_id {
                taken_lower.push(stem.to_lowercase());
            }
        }
    } else {
        let mut stmt = conn.prepare(
            "SELECT id, file_stem FROM worksheets WHERE folder_id IS NULL AND file_stem IS NOT NULL",
        )?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        for row in rows {
            let (id, stem) = row?;
            if id != exclude_ws_id {
                taken_lower.push(stem.to_lowercase());
            }
        }
    }

    let dir = rel_to_os_path(workspace_root, folder_rel);
    for suffix_num in 1..1000usize {
        let candidate = if suffix_num == 1 {
            desired_stem.to_string()
        } else {
            format!("{desired_stem}-{suffix_num}")
        };
        if taken_lower.contains(&candidate.to_lowercase()) {
            continue;
        }
        let disk_path = dir.join(format!("{candidate}.dmw.json"));
        if disk_path.is_file() {
            // Check if the file on disk already belongs to `exclude_ws_id`
            let belongs_to_self = std::fs::read_to_string(&disk_path)
                .ok()
                .and_then(|raw| serde_json::from_str::<WorksheetDocument>(&raw).ok())
                .is_some_and(|d| d.id == exclude_ws_id);
            if !belongs_to_self {
                continue;
            }
        }
        return Ok(candidate);
    }

    Ok(format!(
        "{desired_stem}-{}",
        &uuid::Uuid::new_v4().simple().to_string()[..6]
    ))
}
