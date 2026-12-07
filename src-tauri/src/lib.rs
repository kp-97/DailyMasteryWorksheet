use std::path::{Path, PathBuf};

use base64::Engine as _;
use dmw_core::paths::{app_data_dir, default_db_path, tectonic_cache_dir};
use dmw_core::schema::{
    AnswerBlock, Block, DefinitionBlock, Diagnostic, DiagnosticSeverity, Difficulty, ExportMode,
    Folder, NotationItem, QuestionBlock, WorksheetDocument, WorksheetMetadata, WorksheetSummary,
    WorkspaceConfig, WorkspaceKind,
};
use dmw_core::storage::WorksheetRepository;
use dmw_core::validate::{has_errors, validate_worksheet};
use dmw_latex::runner::{compile_worksheet, discover_tex_engine, CompileResult};
use dmw_latex::template::render_worksheet_latex;
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct AppInfo {
    pub version: String,
    pub core_version: String,
    pub latex_version: String,
    pub repository: String,
}

#[derive(Debug, Serialize)]
pub struct EngineStatus {
    pub available: bool,
    pub engine_name: Option<String>,
    pub engine_path: Option<String>,
    pub cache_warm: bool,
}

#[derive(Debug, Serialize)]
pub struct McpConfigInfo {
    pub binary_path: String,
    pub data_dir: String,
    pub claude_desktop_json: String,
}

#[derive(Debug, Serialize)]
pub struct CompiledPreview {
    pub result: CompileResult,
    pub pdf_base64: Option<String>,
}

fn open_repo() -> Result<WorksheetRepository, String> {
    WorksheetRepository::open(default_db_path()).map_err(|e| e.to_string())
}

fn resolve_mcp_binary_path() -> PathBuf {
    let bin_name = if cfg!(windows) {
        "dmw-mcp.exe"
    } else {
        "dmw-mcp"
    };

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let sibling = exe_dir.join(bin_name);
            if sibling.is_file() {
                return sibling;
            }
            // Check workspace target/{release,debug} by walking ancestors from exe_dir
            for ancestor in exe_dir.ancestors() {
                for profile in ["release", "debug"] {
                    let candidate = ancestor.join("target").join(profile).join(bin_name);
                    if candidate.is_file() {
                        return candidate;
                    }
                }
            }
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors() {
            for profile in ["release", "debug"] {
                let candidate = ancestor.join("target").join(profile).join(bin_name);
                if candidate.is_file() {
                    return candidate;
                }
            }
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            return exe_dir.join(bin_name);
        }
    }

    PathBuf::from(bin_name)
}

fn starter_blocks() -> Vec<Block> {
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
        }),
    ]
}

#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        core_version: dmw_core::CORE_VERSION.to_string(),
        latex_version: dmw_latex::compiler_version().to_string(),
        repository: "kp-97/DailyMasteryWorksheet".to_string(),
    }
}

#[tauri::command]
fn get_engine_status() -> EngineStatus {
    let cache_dir = tectonic_cache_dir();
    let cache_warm = std::fs::read_dir(&cache_dir)
        .map(|mut entries| entries.next().is_some())
        .unwrap_or(false);

    match discover_tex_engine() {
        Some((engine, path)) => EngineStatus {
            available: true,
            engine_name: Some(engine.name().to_string()),
            engine_path: Some(path.to_string_lossy().to_string()),
            cache_warm,
        },
        None => EngineStatus {
            available: false,
            engine_name: None,
            engine_path: None,
            cache_warm,
        },
    }
}

#[tauri::command]
fn get_mcp_config_info() -> McpConfigInfo {
    let binary_path = resolve_mcp_binary_path().to_string_lossy().to_string();
    let data_dir = app_data_dir().to_string_lossy().to_string();

    let snippet = serde_json::json!({
        "mcpServers": {
            "daily-mastery-worksheet": {
                "command": binary_path,
                "env": {
                    "DMW_DATA_DIR": data_dir
                }
            }
        }
    });

    let claude_desktop_json =
        serde_json::to_string_pretty(&snippet).unwrap_or_else(|_| "{}".to_string());

    McpConfigInfo {
        binary_path,
        data_dir,
        claude_desktop_json,
    }
}

#[tauri::command]
fn list_worksheets(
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
fn get_worksheet(id: String) -> Result<WorksheetDocument, String> {
    let repo = open_repo()?;
    repo.get(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn create_worksheet(
    title: String,
    subject: String,
    with_starter: Option<bool>,
) -> Result<WorksheetDocument, String> {
    let repo = open_repo()?;
    let clean_title = if title.trim().is_empty() {
        "Untitled Worksheet".to_string()
    } else {
        title.trim().to_string()
    };
    let blocks = if with_starter.unwrap_or(true) {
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
    repo.create(&doc).map_err(|e| e.to_string())
}

#[tauri::command]
fn duplicate_worksheet(id: String) -> Result<WorksheetDocument, String> {
    let repo = open_repo()?;
    repo.duplicate(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_worksheet(id: String) -> Result<(), String> {
    let repo = open_repo()?;
    repo.delete(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_folders() -> Result<Vec<Folder>, String> {
    let repo = open_repo()?;
    repo.list_folders().map_err(|e| e.to_string())
}

#[tauri::command]
fn create_folder(name: String, parent_id: Option<String>) -> Result<Folder, String> {
    let repo = open_repo()?;
    repo.create_folder(&name, parent_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn rename_folder(id: String, name: String) -> Result<Folder, String> {
    let repo = open_repo()?;
    repo.rename_folder(&id, &name).map_err(|e| e.to_string())
}

#[tauri::command]
fn move_folder(id: String, parent_id: Option<String>) -> Result<(), String> {
    let repo = open_repo()?;
    repo.move_folder(&id, parent_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_folder(id: String) -> Result<(), String> {
    let repo = open_repo()?;
    repo.delete_folder(&id).map_err(|e| e.to_string())
}

#[tauri::command]
fn move_worksheet_to_folder(worksheet_id: String, folder_id: Option<String>) -> Result<(), String> {
    let repo = open_repo()?;
    repo.move_worksheet_to_folder(&worksheet_id, folder_id.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn save_worksheet(doc: WorksheetDocument) -> Result<WorksheetDocument, String> {
    let repo = open_repo()?;
    let WorksheetDocument {
        id,
        metadata,
        layout,
        blocks,
        ..
    } = doc;
    repo.mutate(&id, None, |existing| {
        existing.metadata = metadata;
        existing.layout = layout;
        existing.blocks = blocks;
        Ok(())
    })
    .map_err(|e| e.to_string())
}

#[tauri::command]
fn validate_worksheet_cmd(doc: WorksheetDocument) -> Vec<Diagnostic> {
    validate_worksheet(&doc)
}

#[tauri::command]
async fn compile_worksheet_cmd(
    doc: WorksheetDocument,
    mode: ExportMode,
    interactive_forms: Option<bool>,
) -> CompiledPreview {
    let result = tauri::async_runtime::spawn_blocking(move || {
        compile_worksheet(&doc, mode, interactive_forms)
    })
    .await
    .unwrap_or_else(|e| CompileResult {
        ok: false,
        tex_path: None,
        pdf_path: None,
        tex_source: String::new(),
        page_count: None,
        acroform_field_count: 0,
        engine_used: None,
        cached: false,
        diagnostics: vec![Diagnostic {
            block_id: None,
            severity: DiagnosticSeverity::Error,
            message: format!("Compilation task failed: {e}"),
            tex_line: None,
            hint: None,
        }],
    });

    let pdf_base64 = if result.ok {
        result
            .pdf_path
            .as_deref()
            .and_then(|p| std::fs::read(p).ok())
            .map(|bytes| base64::engine::general_purpose::STANDARD.encode(bytes))
    } else {
        None
    };

    CompiledPreview { result, pdf_base64 }
}

#[tauri::command]
async fn export_worksheet_cmd(
    doc: WorksheetDocument,
    mode: ExportMode,
    format: String,
    interactive_forms: Option<bool>,
    destination_path: String,
) -> Result<String, String> {
    let dest = PathBuf::from(&destination_path);
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create destination directory: {e}"))?;
        }
    }

    match format.trim().to_ascii_lowercase().as_str() {
        "tex" | "latex" | ".tex" => {
            let diags = validate_worksheet(&doc);
            if has_errors(&diags) {
                let summary = diags
                    .iter()
                    .filter(|d| d.severity == DiagnosticSeverity::Error)
                    .map(|d| d.message.as_str())
                    .collect::<Vec<_>>()
                    .join("; ");
                return Err(format!("Validation failed: {summary}"));
            }
            let tex_source = render_worksheet_latex(&doc, mode, interactive_forms)
                .map_err(|e| format!("Failed to render LaTeX: {e}"))?;
            std::fs::write(&dest, tex_source)
                .map_err(|e| format!("Failed to write .tex file: {e}"))?;
            Ok(destination_path)
        }
        "pdf" | ".pdf" => {
            let result = tauri::async_runtime::spawn_blocking(move || {
                compile_worksheet(&doc, mode, interactive_forms)
            })
            .await
            .map_err(|e| format!("Compilation task failed: {e}"))?;

            if !result.ok {
                let summary = result
                    .diagnostics
                    .iter()
                    .filter(|d| d.severity == DiagnosticSeverity::Error)
                    .map(|d| d.message.as_str())
                    .collect::<Vec<_>>()
                    .join("; ");
                return Err(if summary.is_empty() {
                    "LaTeX compilation failed.".to_string()
                } else {
                    summary
                });
            }

            let compiled_pdf = result
                .pdf_path
                .ok_or_else(|| "Compiled PDF path missing from result.".to_string())?;
            std::fs::copy(Path::new(&compiled_pdf), &dest)
                .map_err(|e| format!("Failed to copy PDF to destination: {e}"))?;
            Ok(destination_path)
        }
        other => Err(format!(
            "Unsupported export format '{other}'. Expected 'pdf' or 'tex'."
        )),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init());

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    let builder = builder.plugin(tauri_plugin_updater::Builder::new().build());

    builder
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            get_engine_status,
            get_mcp_config_info,
            list_worksheets,
            get_worksheet,
            create_worksheet,
            duplicate_worksheet,
            delete_worksheet,
            list_folders,
            create_folder,
            rename_folder,
            move_folder,
            delete_folder,
            move_worksheet_to_folder,
            save_worksheet,
            validate_worksheet_cmd,
            compile_worksheet_cmd,
            export_worksheet_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("error while running DailyMasteryWorksheet");
}
