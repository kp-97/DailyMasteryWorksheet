use std::path::PathBuf;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use dmw_core::assets::{
    classify_asset_extension, import_local_asset, is_inline_svg, resolve_worksheet_asset,
    save_asset_bytes,
};
use dmw_core::schema::DiagramKind;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportedAssetResponse {
    pub filename: String,
    pub kind: DiagramKind,
    pub mime_type: String,
    pub size_bytes: u64,
    pub data_url: String,
}

fn encode_data_url(mime_type: &str, bytes: &[u8]) -> String {
    format!("data:{mime_type};base64,{}", STANDARD.encode(bytes))
}

#[tauri::command]
pub fn import_diagram_asset_cmd(
    worksheet_id: String,
    source_path: String,
) -> Result<ImportedAssetResponse, String> {
    let imported = import_local_asset(&worksheet_id, &PathBuf::from(&source_path))
        .map_err(|e| e.to_string())?;
    let dest_path = resolve_worksheet_asset(&worksheet_id, &imported.filename)
        .map_err(|e| e.to_string())?;
    let bytes = std::fs::read(&dest_path).map_err(|e| e.to_string())?;
    let data_url = encode_data_url(&imported.mime_type, &bytes);
    Ok(ImportedAssetResponse {
        filename: imported.filename,
        kind: imported.kind,
        mime_type: imported.mime_type,
        size_bytes: imported.size_bytes,
        data_url,
    })
}

#[tauri::command]
pub fn save_diagram_asset_bytes_cmd(
    worksheet_id: String,
    preferred_stem: String,
    ext: String,
    base64_data: String,
) -> Result<ImportedAssetResponse, String> {
    let bytes = STANDARD
        .decode(base64_data.trim())
        .map_err(|e| format!("Invalid base64 asset data: {e}"))?;
    let imported = save_asset_bytes(&worksheet_id, &preferred_stem, &ext, &bytes)
        .map_err(|e| e.to_string())?;
    let data_url = encode_data_url(&imported.mime_type, &bytes);
    Ok(ImportedAssetResponse {
        filename: imported.filename,
        kind: imported.kind,
        mime_type: imported.mime_type,
        size_bytes: imported.size_bytes,
        data_url,
    })
}

#[tauri::command]
pub fn read_diagram_asset_preview_cmd(
    worksheet_id: String,
    filename: String,
) -> Result<String, String> {
    if is_inline_svg(&filename) {
        return Ok(encode_data_url("image/svg+xml", filename.as_bytes()));
    }
    let path = resolve_worksheet_asset(&worksheet_id, &filename).map_err(|e| e.to_string())?;
    if !path.is_file() {
        return Err(format!("Asset '{filename}' not found"));
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    let (_, mime_type) = classify_asset_extension(ext)
        .ok_or_else(|| format!("Unsupported image extension '.{ext}'"))?;
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
    Ok(encode_data_url(mime_type, &bytes))
}
