use dmw_core::paths::default_db_path;
use dmw_core::schema::{
    AnswerBlock, Block, DefinitionBlock, Difficulty, Folder, NotationItem, QuestionBlock,
    WorksheetDocument, WorksheetMetadata, WorksheetSummary, WorkspaceConfig, WorkspaceKind,
};
use dmw_core::storage::WorksheetRepository;
use dmw_latex::workspace_files::sync_worksheet_tex;

pub(crate) fn open_repo() -> Result<WorksheetRepository, String> {
    WorksheetRepository::open(default_db_path()).map_err(|e| e.to_string())
}

pub(crate) fn starter_blocks() -> Vec<Block> {
    vec![
        Block::Definition(DefinitionBlock {
            id: "def_01".to_string(),
            term: "Derivative".to_string(),
            statement: "The derivative of $f$ at $x$ is $f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}$, provided the limit exists.".to_string(),
            intuition: Some(
                "Measures the instantaneous rate of change (slope of the tangent line) at $x$."
                    .to_string(),
            ),
            notation: vec![NotationItem {
                symbol: "$f'(x)$".to_string(),
                meaning: "First derivative of $f$ with respect to $x$".to_string(),
            }],
            page_break_before: false,
            diagrams: vec![],
        }),
        Block::Question(QuestionBlock {
            id: "q_01".to_string(),
            prompt: "Find the derivative of $f(x) = 3x^2 - 4x + 7$ and evaluate $f'(2)$.".to_string(),
            parts: vec![],
            difficulty: Some(Difficulty::Standard),
            points: Some(4),
            workspace: Some(WorkspaceConfig {
                kind: WorkspaceKind::Lined,
                height_mm: Some(36),
                lines: Some(4),
            }),
            fillable: true,
            page_break_before: false,
            diagrams: vec![],
        }),
        Block::Answer(AnswerBlock {
            id: "a_01".to_string(),
            question_id: Some("q_01".to_string()),
            final_answer: "$f'(x) = 6x - 4$, so $f'(2) = 8$.".to_string(),
            steps: vec![
                "Apply the power rule term-by-term: $\\frac{d}{dx}(3x^2) = 6x$, $\\frac{d}{dx}(-4x) = -4$, $\\frac{d}{dx}(7) = 0$.".to_string(),
                "Substitute $x = 2$: $f'(2) = 6(2) - 4 = 8$.".to_string(),
            ],
            notes: Some("Award 2 points for $f'(x)$ and 2 points for evaluating $f'(2)$.".to_string()),
            page_break_before: false,
            diagrams: vec![],
        }),
    ]
}

#[tauri::command]
pub(crate) fn list_worksheets(
    query: Option<String>,
    subject: Option<String>,
    tag: Option<String>,
) -> Result<Vec<WorksheetSummary>, String> {
    let repo = open_repo()?;
    let trimmed_query = query.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let trimmed_subject = subject.as_deref().map(str::trim).filter(|s| !s.is_empty());
    let trimmed_tag = tag.as_deref().map(str::trim).filter(|s| !s.is_empty());
    repo.list(trimmed_query, trimmed_subject, trimmed_tag, None)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn get_worksheet(id: String) -> Result<WorksheetDocument, String> {
    let repo = open_repo()?;
    repo.get(&id).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn create_worksheet(
    title: String,
    subject: String,
    with_starter: Option<bool>,
) -> Result<WorksheetDocument, String> {
    let repo = open_repo()?;
    let clean_title = title.trim().to_string();
    let blocks = if with_starter.unwrap_or(false) {
        starter_blocks()
    } else {
        Vec::new()
    };
    let doc = WorksheetDocument::new(
        WorksheetMetadata {
            title: clean_title,
            subtitle: None,
            subject: subject.trim().to_string(),
            tags: Vec::new(),
            author: None,
            date: None,
            show_student_header: true,
            duration: None,
            instructions: None,
            header_left: None,
            header_center: None,
            header_right: None,
            footer_left: None,
            footer_center: None,
            footer_right: None,
        },
        None,
        blocks,
    );
    let created = repo.create(&doc).map_err(|e| e.to_string())?;
    sync_worksheet_tex(&repo, &created);
    Ok(created)
}

#[tauri::command]
pub(crate) fn duplicate_worksheet(id: String) -> Result<WorksheetDocument, String> {
    let repo = open_repo()?;
    let copy = repo.duplicate(&id).map_err(|e| e.to_string())?;
    sync_worksheet_tex(&repo, &copy);
    Ok(copy)
}

#[tauri::command]
pub(crate) fn delete_worksheet(id: String) -> Result<(), String> {
    let repo = open_repo()?;
    repo.delete(&id).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn list_folders() -> Result<Vec<Folder>, String> {
    let repo = open_repo()?;
    repo.list_folders().map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn create_folder(name: String, parent_id: Option<String>) -> Result<Folder, String> {
    let repo = open_repo()?;
    repo.create_folder(&name, parent_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn rename_folder(id: String, name: String) -> Result<Folder, String> {
    let repo = open_repo()?;
    repo.rename_folder(&id, &name).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn move_folder(id: String, parent_id: Option<String>) -> Result<(), String> {
    let repo = open_repo()?;
    repo.move_folder(&id, parent_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn delete_folder(id: String) -> Result<(), String> {
    let repo = open_repo()?;
    repo.delete_folder(&id).map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn move_worksheet_to_folder(
    worksheet_id: String,
    folder_id: Option<String>,
) -> Result<(), String> {
    let repo = open_repo()?;
    repo.move_worksheet_to_folder(&worksheet_id, folder_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub(crate) fn save_worksheet(doc: WorksheetDocument) -> Result<WorksheetDocument, String> {
    let repo = open_repo()?;
    let WorksheetDocument {
        id,
        metadata,
        layout,
        blocks,
        ..
    } = doc;
    let saved = repo
        .mutate(&id, None, |existing| {
            existing.metadata = metadata;
            existing.layout = layout;
            existing.blocks = blocks;
            Ok(())
        })
        .map_err(|e| e.to_string())?;
    sync_worksheet_tex(&repo, &saved);
    Ok(saved)
}
