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

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Block {
    Section(SectionBlock),
    Definition(DefinitionBlock),
    Explanation(ExplanationBlock),
    Question(QuestionBlock),
    Answer(AnswerBlock),
    Diagram(DiagramBlock),
}

impl Block {
    pub fn id(&self) -> &str {
        match self {
            Block::Section(b) => &b.id,
            Block::Definition(b) => &b.id,
            Block::Explanation(b) => &b.id,
            Block::Question(b) => &b.id,
            Block::Answer(b) => &b.id,
            Block::Diagram(b) => &b.id,
        }
    }

    pub fn kind_name(&self) -> &'static str {
        match self {
            Block::Section(_) => "section",
            Block::Definition(_) => "definition",
            Block::Explanation(_) => "explanation",
            Block::Question(_) => "question",
            Block::Answer(_) => "answer",
            Block::Diagram(_) => "diagram",
        }
    }

    pub fn page_break_before(&self) -> bool {
        match self {
            Block::Section(b) => b.page_break_before,
            Block::Definition(b) => b.page_break_before,
            Block::Explanation(b) => b.page_break_before,
            Block::Question(b) => b.page_break_before,
            Block::Answer(b) => b.page_break_before,
            Block::Diagram(b) => b.page_break_before,
        }
    }

    pub fn embedded_diagrams(&self) -> &[EmbeddedDiagram] {
        match self {
            Block::Section(b) => &b.diagrams,
            Block::Definition(b) => &b.diagrams,
            Block::Explanation(b) => &b.diagrams,
            Block::Question(b) => &b.diagrams,
            Block::Answer(b) => &b.diagrams,
            Block::Diagram(_) => &[],
        }
    }

    pub fn embedded_diagrams_mut(&mut self) -> Option<&mut Vec<EmbeddedDiagram>> {
        match self {
            Block::Section(b) => Some(&mut b.diagrams),
            Block::Definition(b) => Some(&mut b.diagrams),
            Block::Explanation(b) => Some(&mut b.diagrams),
            Block::Question(b) => Some(&mut b.diagrams),
            Block::Answer(b) => Some(&mut b.diagrams),
            Block::Diagram(_) => None,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum DiagramPlacement {
    Above,
    #[default]
    Below,
    Beside,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct EmbeddedDiagram {
    pub kind: DiagramKind,
    pub source: String,
    #[serde(default)]
    pub placement: DiagramPlacement,
    #[serde(default = "default_embedded_width_fraction")]
    pub width_fraction: f32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alt_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct SectionBlock {
    pub id: String,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(default)]
    pub page_break_before: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub diagrams: Vec<EmbeddedDiagram>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct NotationItem {
    pub symbol: String,
    pub meaning: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct DefinitionBlock {
    pub id: String,
    pub term: String,
    pub statement: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub intuition: Option<String>,
    #[serde(default)]
    pub notation: Vec<NotationItem>,
    #[serde(default)]
    pub page_break_before: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub diagrams: Vec<EmbeddedDiagram>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CalloutKind {
    Tip,
    Pitfall,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct Callout {
    pub kind: CalloutKind,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct ExplanationBlock {
    pub id: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub steps: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub callout: Option<Callout>,
    #[serde(default)]
    pub page_break_before: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub diagrams: Vec<EmbeddedDiagram>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Difficulty {
    Foundational,
    Standard,
    Challenge,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum WorkspaceKind {
    #[default]
    Blank,
    Lined,
    Grid,
    ShortAnswer,
    None,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct WorkspaceConfig {
    #[serde(default)]
    pub kind: WorkspaceKind,
    /// Height in millimetres for `blank`, `lined`, or `grid` workspaces (default 35mm).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub height_mm: Option<u16>,
    /// Number of ruled lines for `lined` workspaces (derived from `height_mm` if omitted).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lines: Option<u8>,
}

impl Default for WorkspaceConfig {
    fn default() -> Self {
        Self {
            kind: WorkspaceKind::Blank,
            height_mm: Some(35),
            lines: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct QuestionPart {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    pub prompt: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace: Option<WorkspaceConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct QuestionBlock {
    pub id: String,
    pub prompt: String,
    #[serde(default)]
    pub parts: Vec<QuestionPart>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub difficulty: Option<Difficulty>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub points: Option<u16>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace: Option<WorkspaceConfig>,
    #[serde(default = "default_true")]
    pub fillable: bool,
    #[serde(default)]
    pub page_break_before: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub diagrams: Vec<EmbeddedDiagram>,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct AnswerBlock {
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub question_id: Option<String>,
    pub final_answer: String,
    #[serde(default)]
    pub steps: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub notes: Option<String>,
    #[serde(default)]
    pub page_break_before: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub diagrams: Vec<EmbeddedDiagram>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DiagramKind {
    Tikz,
    Svg,
    Image,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, JsonSchema, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum Alignment {
    #[default]
    Center,
    Left,
    Right,
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct DiagramBlock {
    pub id: String,
    pub kind: DiagramKind,
    pub source: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub caption: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub alt_text: Option<String>,
    #[serde(default = "default_width_fraction")]
    pub width_fraction: f32,
    #[serde(default)]
    pub alignment: Alignment,
    #[serde(default)]
    pub page_break_before: bool,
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

fn default_true() -> bool {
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

fn default_width_fraction() -> f32 {
    0.75
}

fn default_embedded_width_fraction() -> f32 {
    0.55
}
