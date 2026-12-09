use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};
use thiserror::Error;
use uuid::Uuid;

use crate::paths::worksheet_assets_dir;
use crate::schema::DiagramKind;

pub const ALLOWED_IMAGE_EXTENSIONS: &[&str] = &["svg", "png", "jpg", "jpeg"];

#[derive(Debug, Error)]
pub enum AssetError {
    #[error("unsupported asset extension '{0}'; expected one of: svg, png, jpg, jpeg")]
    UnsupportedExtension(String),
    #[error("invalid asset path '{0}': path must be relative without '..'")]
    InvalidPath(String),
    #[error("asset file not found: {0}")]
    NotFound(String),
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ImportedAsset {
    pub filename: String,
    pub kind: DiagramKind,
    pub mime_type: String,
    pub size_bytes: u64,
}

/// Returns `true` if `source` looks like inline SVG markup rather than a file path.
pub fn is_inline_svg(source: &str) -> bool {
    let trimmed = source.trim_start();
    trimmed.starts_with("<svg") || trimmed.starts_with("<?xml")
}

/// Validates that a relative asset filename contains no traversal or absolute components.
pub fn validate_relative_asset_path(rel: &str) -> Result<PathBuf, AssetError> {
    let trimmed = rel.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.starts_with('/')
        || trimmed.starts_with('\\')
        || trimmed.contains(":\\")
        || trimmed.contains(":/")
    {
        return Err(AssetError::InvalidPath(rel.to_string()));
    }
    let path = PathBuf::from(trimmed);
    for comp in path.components() {
        match comp {
            Component::Normal(_) => {}
            _ => return Err(AssetError::InvalidPath(rel.to_string())),
        }
    }
    Ok(path)
}

/// Resolves a relative asset filename inside `<app_data_dir>/assets/<worksheet_id>/`.
pub fn resolve_worksheet_asset(worksheet_id: &str, rel: &str) -> Result<PathBuf, AssetError> {
    let rel_path = validate_relative_asset_path(rel)?;
    Ok(worksheet_assets_dir(worksheet_id).join(rel_path))
}

/// Maps a file extension (case-insensitive) to its MIME type and `DiagramKind`.
pub fn classify_asset_extension(ext: &str) -> Option<(DiagramKind, &'static str)> {
    match ext.to_ascii_lowercase().as_str() {
        "svg" => Some((DiagramKind::Svg, "image/svg+xml")),
        "png" => Some((DiagramKind::Image, "image/png")),
        "jpg" | "jpeg" => Some((DiagramKind::Image, "image/jpeg")),
        _ => None,
    }
}

/// Sanitizes an arbitrary filename stem into a LaTeX-safe ASCII filename stem.
pub fn sanitize_asset_stem(stem: &str) -> String {
    let mut out = String::with_capacity(stem.len());
    for ch in stem.chars() {
        if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
            out.push(ch);
        } else if ch.is_whitespace() || ch == '.' {
            out.push('_');
        }
    }
    let trimmed = out.trim_matches('_').to_string();
    if trimmed.is_empty() {
        "diagram".to_string()
    } else {
        trimmed
    }
}

/// Copies a local `.svg`, `.png`, `.jpg`, or `.jpeg` file into
/// `<app_data_dir>/assets/<worksheet_id>/` and returns metadata for the imported asset.
pub fn import_local_asset(
    worksheet_id: &str,
    source_path: &Path,
) -> Result<ImportedAsset, AssetError> {
    if !source_path.is_file() {
        return Err(AssetError::NotFound(
            source_path.to_string_lossy().to_string(),
        ));
    }

    let ext = source_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let (kind, mime_type) = classify_asset_extension(&ext)
        .ok_or_else(|| AssetError::UnsupportedExtension(ext.clone()))?;

    let stem = source_path
        .file_stem()
        .and_then(|s| s.to_str())
        .map(sanitize_asset_stem)
        .unwrap_or_else(|| "diagram".to_string());

    let dest_dir = worksheet_assets_dir(worksheet_id);
    std::fs::create_dir_all(&dest_dir)?;

    let mut filename = format!("{stem}.{ext}");
    let mut dest_path = dest_dir.join(&filename);
    if dest_path.exists() {
        let short_id = &Uuid::new_v4().simple().to_string()[..6];
        filename = format!("{stem}_{short_id}.{ext}");
        dest_path = dest_dir.join(&filename);
    }

    std::fs::copy(source_path, &dest_path)?;
    let size_bytes = std::fs::metadata(&dest_path)?.len();

    Ok(ImportedAsset {
        filename,
        kind,
        mime_type: mime_type.to_string(),
        size_bytes,
    })
}

/// Writes raw bytes (e.g. from an in-app drawing canvas or browser upload) into
/// `<app_data_dir>/assets/<worksheet_id>/`.
pub fn save_asset_bytes(
    worksheet_id: &str,
    preferred_stem: &str,
    ext: &str,
    bytes: &[u8],
) -> Result<ImportedAsset, AssetError> {
    let ext_lower = ext.trim_start_matches('.').to_ascii_lowercase();
    let (kind, mime_type) = classify_asset_extension(&ext_lower)
        .ok_or_else(|| AssetError::UnsupportedExtension(ext_lower.clone()))?;

    let stem = sanitize_asset_stem(preferred_stem);
    let dest_dir = worksheet_assets_dir(worksheet_id);
    std::fs::create_dir_all(&dest_dir)?;

    let mut filename = format!("{stem}.{ext_lower}");
    let mut dest_path = dest_dir.join(&filename);
    if dest_path.exists() {
        let short_id = &Uuid::new_v4().simple().to_string()[..6];
        filename = format!("{stem}_{short_id}.{ext_lower}");
        dest_path = dest_dir.join(&filename);
    }

    std::fs::write(&dest_path, bytes)?;
    Ok(ImportedAsset {
        filename,
        kind,
        mime_type: mime_type.to_string(),
        size_bytes: bytes.len() as u64,
    })
}

/// Copies a relative asset file from one worksheet's asset directory to another
/// (used when duplicating worksheets or inserting saved library blocks).
pub fn copy_worksheet_asset(
    from_worksheet_id: &str,
    to_worksheet_id: &str,
    rel: &str,
) -> Result<Option<String>, AssetError> {
    if from_worksheet_id == to_worksheet_id || is_inline_svg(rel) {
        return Ok(Some(rel.to_string()));
    }
    let src = resolve_worksheet_asset(from_worksheet_id, rel)?;
    if !src.is_file() {
        return Ok(None);
    }
    let imported = import_local_asset(to_worksheet_id, &src)?;
    Ok(Some(imported.filename))
}
