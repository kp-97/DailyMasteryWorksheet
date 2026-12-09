use dmw_core::schema::{Block, ExportMode, LayoutConfig, WorksheetMetadata};
use dmw_core::storage::StorageError;
use schemars::{schema_for, JsonSchema};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::protocol::{ERR_INTERNAL, ERR_INVALID_PARAMS};

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct ListWorksheetsArgs {
    #[serde(default)]
    pub(super) query: Option<String>,
    #[serde(default)]
    pub(super) subject: Option<String>,
    #[serde(default)]
    pub(super) tag: Option<String>,
    #[serde(default)]
    pub(super) limit: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct GetWorksheetArgs {
    pub(super) worksheet_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct CreateWorksheetArgs {
    pub(super) metadata: WorksheetMetadata,
    #[serde(default)]
    pub(super) layout: Option<LayoutConfig>,
    #[serde(default)]
    pub(super) blocks: Vec<Block>,
    /// Optional relative folder path inside the mounted workspace (e.g. "Calculus/Unit 1").
    /// Created automatically on disk if missing.
    #[serde(default)]
    pub(super) folder_path: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct UpdateWorksheetMetadataArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) expected_revision: Option<i64>,
    #[serde(default)]
    pub(super) metadata: Option<WorksheetMetadata>,
    #[serde(default)]
    pub(super) layout: Option<LayoutConfig>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct AddBlockArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) expected_revision: Option<i64>,
    pub(super) block: Block,
    #[serde(default)]
    pub(super) index: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct AddBlocksBatchArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) expected_revision: Option<i64>,
    pub(super) blocks: Vec<Block>,
    #[serde(default)]
    pub(super) index: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct UpdateBlockArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) expected_revision: Option<i64>,
    pub(super) block_id: String,
    pub(super) block: Block,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct DeleteBlockArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) expected_revision: Option<i64>,
    pub(super) block_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct ReorderBlocksArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) expected_revision: Option<i64>,
    pub(super) block_ids: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct ValidateWorksheetArgs {
    pub(super) worksheet_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct CompileWorksheetArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) mode: ExportMode,
    #[serde(default)]
    pub(super) interactive_forms: Option<bool>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct RenderWorksheetPreviewArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) mode: ExportMode,
    /// Optional 1-based page numbers to render (defaults to first 6 pages; max 6 per call).
    #[serde(default)]
    pub(super) pages: Option<Vec<usize>>,
    /// Rasterization DPI (default 150, clamped to 72..=200).
    #[serde(default)]
    pub(super) dpi: Option<u16>,
    #[serde(default)]
    pub(super) interactive_forms: Option<bool>,
}

#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(super) enum ExportFormat {
    #[default]
    Pdf,
    Tex,
    Both,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub(super) struct ExportWorksheetArgs {
    pub(super) worksheet_id: String,
    #[serde(default)]
    pub(super) mode: ExportMode,
    #[serde(default)]
    pub(super) format: ExportFormat,
    #[serde(default)]
    pub(super) interactive_forms: Option<bool>,
    pub(super) output_dir: String,
}

#[derive(Debug, Deserialize)]
pub(super) struct ToolCallParams {
    pub(super) name: String,
    #[serde(default)]
    pub(super) arguments: Option<Value>,
}

#[derive(Debug, Deserialize)]
pub(super) struct ResourceReadParams {
    pub(super) uri: String,
}

#[derive(Debug, Deserialize)]
pub(super) struct PromptGetParams {
    pub(super) name: String,
    #[serde(default)]
    pub(super) arguments: Option<serde_json::Map<String, Value>>,
}

pub(super) fn parse_args<T: for<'de> Deserialize<'de>>(raw: Value) -> Result<T, (i64, String)> {
    serde_json::from_value(raw)
        .map_err(|e| (ERR_INVALID_PARAMS, format!("Invalid tool arguments: {e}")))
}

pub(super) fn to_value<T: Serialize>(v: T) -> Result<Value, (i64, String)> {
    serde_json::to_value(v).map_err(|e| (ERR_INTERNAL, format!("Serialization error: {e}")))
}

pub(super) fn storage_error_json(err: &StorageError) -> Value {
    match err {
        StorageError::RevisionConflict { expected, actual } => json!({
            "error": err.to_string(),
            "code": "revision_conflict",
            "expected_revision": expected,
            "actual_revision": actual,
        }),
        StorageError::NotFound(id) => json!({
            "error": err.to_string(),
            "code": "not_found",
            "worksheet_id": id,
        }),
        StorageError::BlockNotFound(bid) => json!({
            "error": err.to_string(),
            "code": "block_not_found",
            "block_id": bid,
        }),
        _ => json!({
            "error": err.to_string(),
            "code": "storage_error",
        }),
    }
}

pub(super) fn mode_suffix(mode: ExportMode) -> &'static str {
    match mode {
        ExportMode::Student => "student",
        ExportMode::AnswerKeyInline => "answer_key_inline",
        ExportMode::AnswerKeyAppendix => "answer_key_appendix",
    }
}

pub(super) fn sanitize_filename(title: &str, fallback_id: &str) -> String {
    let mut out = String::new();
    let mut prev_underscore = false;
    for ch in title.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_underscore = false;
        } else if !prev_underscore && !out.is_empty() {
            out.push('_');
            prev_underscore = true;
        }
    }
    let trimmed = out.trim_matches('_');
    if trimmed.is_empty() {
        fallback_id.to_string()
    } else {
        trimmed.to_string()
    }
}

pub(super) fn schema_value<T: JsonSchema>() -> Value {
    serde_json::to_value(schema_for!(T)).unwrap_or_else(|_| json!({ "type": "object" }))
}
