use chrono::{DateTime, Utc};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::{default_true, Alignment};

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

    pub fn set_id(&mut self, new_id: String) {
        match self {
            Block::Section(b) => b.id = new_id,
            Block::Definition(b) => b.id = new_id,
            Block::Explanation(b) => b.id = new_id,
            Block::Question(b) => b.id = new_id,
            Block::Answer(b) => b.id = new_id,
            Block::Diagram(b) => b.id = new_id,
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

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema, PartialEq)]
pub struct LibraryBlock {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub subject: String,
    #[serde(default)]
    pub tags: Vec<String>,
    pub block_type: String,
    pub block: Block,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_worksheet_id: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

fn default_width_fraction() -> f32 {
    0.75
}

fn default_embedded_width_fraction() -> f32 {
    0.55
}
