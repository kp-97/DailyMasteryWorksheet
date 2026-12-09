mod blocks;

pub use blocks::*;

use chrono::{DateTime, Utc};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Canonical worksheet document — the single source of truth shared by
/// the desktop UI, LaTeX compiler, and MCP server.
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct WorksheetDocument {
    pub id: String,
    pub revision: i64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub metadata: WorksheetMetadata,
    #[serde(default)]
    pub layout: LayoutConfig,
    #[serde(default)]
    pub blocks: Vec<Block>,
}

impl WorksheetDocument {
    pub fn new(
        metadata: WorksheetMetadata,
        layout: Option<LayoutConfig>,
        blocks: Vec<Block>,
    ) -> Self {
        let now = Utc::now();
        Self {
            id: format!("ws_{}", Uuid::new_v4().simple()),
            revision: 1,
            created_at: now,
            updated_at: now,
            metadata,
            layout: layout.unwrap_or_default(),
            blocks,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct WorksheetMetadata {
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub author: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub date: Option<String>,
    #[serde(default = "default_true")]
    pub show_student_header: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub duration: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub instructions: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header_left: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header_center: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header_right: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub footer_left: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub footer_center: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub footer_right: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct StudentHeaderField {
    pub id: String,
    pub label: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

pub fn default_student_header_fields() -> Vec<StudentHeaderField> {
    vec![
        StudentHeaderField {
            id: "name".to_string(),
            label: "Name".to_string(),
            enabled: true,
        },
        StudentHeaderField {
            id: "date".to_string(),
            label: "Date".to_string(),
            enabled: true,
        },
        StudentHeaderField {
            id: "class".to_string(),
            label: "Class".to_string(),
            enabled: true,
        },
    ]
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct LayoutConfig {
    #[serde(default)]
    pub preset: LayoutPreset,
    #[serde(default)]
    pub paper_size: PaperSize,
    #[serde(default = "default_font_size")]
    pub font_size_pt: u8,
    #[serde(default = "default_margin_mm")]
    pub margin_mm: u8,
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    #[serde(default = "default_true")]
    pub interactive_forms: bool,
    #[serde(default = "default_true")]
    pub print_grayscale_safe: bool,
    #[serde(default = "default_page_number_alignment")]
    pub page_number_alignment: Alignment,
    #[serde(default = "default_student_header_fields")]
    pub student_header_fields: Vec<StudentHeaderField>,
    #[serde(default)]
    pub answer_parts_new_line_educator: bool,
    #[serde(default)]
    pub answer_parts_new_line_answers: bool,
}

impl Default for LayoutConfig {
    fn default() -> Self {
        Self {
            preset: LayoutPreset::CleanMastery,
            paper_size: PaperSize::A4,
            font_size_pt: default_font_size(),
            margin_mm: default_margin_mm(),
            accent_color: default_accent_color(),
            interactive_forms: true,
            print_grayscale_safe: true,
            page_number_alignment: default_page_number_alignment(),
            student_header_fields: default_student_header_fields(),
            answer_parts_new_line_educator: false,
            answer_parts_new_line_answers: false,
        }
    }
}

fn default_page_number_alignment() -> Alignment {
    Alignment::Right
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum LayoutPreset {
    #[default]
    CleanMastery,
    CompactDrill,
    ExamSheet,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum PaperSize {
    #[default]
    A4,
    Letter,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum ExportMode {
    #[default]
    Student,
    AnswerKeyInline,
    AnswerKeyAppendix,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum Alignment {
    #[default]
    Center,
    Left,
    Right,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct Folder {
    pub id: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub parent_id: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct WorksheetSummary {
    pub id: String,
    pub title: String,
    pub subject: String,
    pub tags: Vec<String>,
    pub revision: i64,
    pub block_count: usize,
    pub updated_at: DateTime<Utc>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub folder_id: Option<String>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DiagnosticSeverity {
    Error,
    Warning,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
pub struct Diagnostic {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub block_id: Option<String>,
    pub severity: DiagnosticSeverity,
    pub message: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub tex_line: Option<usize>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hint: Option<String>,
}

pub(crate) fn default_true() -> bool {
    true
}

fn default_font_size() -> u8 {
    11
}

fn default_margin_mm() -> u8 {
    18
}

fn default_accent_color() -> String {
    "slate_blue".to_string()
}
