use std::io::{Cursor, Read as _, Write as _};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use base64::Engine as _;
use dmw_core::paths::{app_data_dir, assets_dir, builds_dir, default_db_path, tectonic_cache_dir};
use dmw_core::schema::{
    AnswerBlock, Block, DefinitionBlock, Diagnostic, DiagnosticSeverity, Difficulty, ExportMode,
    Folder, NotationItem, QuestionBlock, WorksheetDocument, WorksheetMetadata, WorksheetSummary,
    WorkspaceConfig, WorkspaceKind,
};
use dmw_core::settings::{load_settings, save_settings, AppSettings};
use dmw_core::storage::WorksheetRepository;
use dmw_core::validate::{has_errors, validate_worksheet};
use dmw_latex::runner::{clear_build_cache, compile_worksheet, discover_tex_engine, CompileResult};
use dmw_latex::template::render_worksheet_latex;
use serde::Serialize;
use tauri::Manager as _;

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
    pub builds_dir: String,
    pub tectonic_cache_dir: String,
}

#[derive(Debug, Serialize)]
pub struct McpConfigInfo {
    pub binary_path: String,
    pub data_dir: String,
    pub claude_desktop_json: String,
}

#[derive(Debug, Serialize)]
pub struct McpServerStatus {
    /// Master persisted switch controlling BOTH stdio and HTTP MCP access.
    pub mcp_enabled: bool,
    /// True if the local HTTP MCP endpoint is currently running (managed or external).
    pub running: bool,
    /// True if an external HTTP MCP server is already responding on `port`.
    pub external_http: bool,
    pub binary_found: bool,
    pub binary_path: String,
    pub endpoint_url: Option<String>,
    pub health_url: Option<String>,
    pub token: Option<String>,
    pub port: u16,
}

const DEFAULT_MCP_HTTP_PORT: u16 = 3847;

fn check_http_health(port: u16) -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));
    let req =
        format!("GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 256];
    let Ok(n) = stream.read(&mut buf) else {
        return false;
    };
    let resp = String::from_utf8_lossy(&buf[..n]);
    resp.contains("200 OK") && resp.contains("dmw-mcp")
}

struct RunningMcpServer {
    child: Child,
    port: u16,
    token: String,
}

#[derive(Default)]
struct McpServerState(Mutex<Option<RunningMcpServer>>);

impl McpServerState {
    fn stop_locked(guard: &mut Option<RunningMcpServer>) {
        if let Some(mut srv) = guard.take() {
            let _ = srv.child.kill();
            let _ = srv.child.wait();
        }
    }

    fn status_from_guard(guard: &mut Option<RunningMcpServer>) -> McpServerStatus {
        let mcp_enabled = load_settings().mcp_enabled;
        let binary_path_buf = resolve_mcp_binary_path();
        let binary_found = binary_path_buf.is_file();
        let binary_path = binary_path_buf.to_string_lossy().to_string();

        // Check if a previously spawned child exited unexpectedly
        if let Some(srv) = guard.as_mut() {
            match srv.child.try_wait() {
                Ok(Some(_)) | Err(_) => {
                    *guard = None;
                }
                Ok(None) => {}
            }
        }

        if let Some(srv) = guard.as_ref() {
            McpServerStatus {
                mcp_enabled,
                running: true,
                external_http: false,
                binary_found,
                binary_path,
                endpoint_url: Some(format!("http://127.0.0.1:{}/mcp", srv.port)),
                health_url: Some(format!("http://127.0.0.1:{}/health", srv.port)),
                token: Some(srv.token.clone()),
                port: srv.port,
            }
        } else {
            let external_http = check_http_health(DEFAULT_MCP_HTTP_PORT);
            McpServerStatus {
                mcp_enabled,
                running: external_http,
                external_http,
                binary_found,
                binary_path,
                endpoint_url: if external_http {
                    Some(format!("http://127.0.0.1:{DEFAULT_MCP_HTTP_PORT}/mcp"))
                } else {
                    None
                },
                health_url: if external_http {
                    Some(format!("http://127.0.0.1:{DEFAULT_MCP_HTTP_PORT}/health"))
                } else {
                    None
                },
                token: None,
                port: DEFAULT_MCP_HTTP_PORT,
            }
        }
    }
}

#[derive(Debug, Serialize)]
pub struct CompiledPreview {
    pub result: CompileResult,
    pub pdf_base64: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ExportBothResult {
    pub student_pdf_path: String,
    pub answer_key_pdf_path: String,
}

fn slugify_title(input: &str) -> String {
    let mut slug = String::new();
    let mut prev_dash = false;
    for ch in input.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch.to_ascii_lowercase());
            prev_dash = false;
        } else if !prev_dash && !slug.is_empty() {
            slug.push('-');
            prev_dash = true;
        }
    }
    let trimmed = slug.trim_matches('-');
    let truncated: String = trimmed.chars().take(60).collect();
    let final_slug = truncated.trim_end_matches('-');
    if final_slug.is_empty() {
        "worksheet".to_string()
    } else {
        final_slug.to_string()
    }
}

fn compile_error_summary(result: &CompileResult) -> String {
    let summary = result
        .diagnostics
        .iter()
        .filter(|d| d.severity == DiagnosticSeverity::Error)
        .map(|d| d.message.as_str())
        .collect::<Vec<_>>()
        .join("; ");
    if summary.is_empty() {
        "LaTeX compilation failed.".to_string()
    } else {
        summary
    }
}

fn collect_asset_files(root: &Path, current: &Path, out: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = std::fs::read_dir(current) else {
        return;
    };
    let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    paths.sort();
    for path in paths {
        if path.is_dir() {
            collect_asset_files(root, &path, out);
        } else if path.is_file() {
            if let Ok(rel) = path.strip_prefix(root) {
                let rel_str = rel
                    .components()
                    .map(|c| c.as_os_str().to_string_lossy().to_string())
                    .collect::<Vec<_>>()
                    .join("/");
                if !rel_str.is_empty() {
                    out.push((rel_str, path));
                }
            }
        }
    }
}

pub fn build_zip_bundle_bytes(
    doc: &WorksheetDocument,
    mode: ExportMode,
    interactive_forms: bool,
    assets_root: Option<&Path>,
) -> Result<Vec<u8>, String> {
    let diags = validate_worksheet(doc);
    if has_errors(&diags) {
        let summary = diags
            .iter()
            .filter(|d| d.severity == DiagnosticSeverity::Error)
            .map(|d| d.message.as_str())
            .collect::<Vec<_>>()
            .join("; ");
        return Err(format!("Validation failed: {summary}"));
    }

    let tex_source = render_worksheet_latex(doc, mode, Some(interactive_forms))
        .map_err(|e| format!("Failed to render LaTeX: {e}"))?;
    let json_source = serde_json::to_string_pretty(doc)
        .map_err(|e| format!("Failed to serialize worksheet JSON: {e}"))?;

    let cursor = Cursor::new(Vec::new());
    let mut writer = zip::ZipWriter::new(cursor);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);

    writer
        .start_file("worksheet.tex", options)
        .map_err(|e| format!("Failed to add worksheet.tex to zip: {e}"))?;
    writer
        .write_all(tex_source.as_bytes())
        .map_err(|e| format!("Failed to write worksheet.tex to zip: {e}"))?;

    writer
        .start_file("worksheet.dmw.json", options)
        .map_err(|e| format!("Failed to add worksheet.dmw.json to zip: {e}"))?;
    writer
        .write_all(json_source.as_bytes())
        .map_err(|e| format!("Failed to write worksheet.dmw.json to zip: {e}"))?;

    if let Some(root) = assets_root {
        let doc_assets_dir = root.join(&doc.id);
        if doc_assets_dir.is_dir() {
            let mut files = Vec::new();
            collect_asset_files(&doc_assets_dir, &doc_assets_dir, &mut files);
            for (rel_path, full_path) in files {
                let bytes = std::fs::read(&full_path)
                    .map_err(|e| format!("Failed to read asset '{}': {e}", full_path.display()))?;
                let zip_entry = format!("assets/{rel_path}");
                writer
                    .start_file(&zip_entry, options)
                    .map_err(|e| format!("Failed to add asset '{zip_entry}' to zip: {e}"))?;
                writer
                    .write_all(&bytes)
                    .map_err(|e| format!("Failed to write asset '{zip_entry}' to zip: {e}"))?;
            }
        }
    }

    let cursor = writer
        .finish()
        .map_err(|e| format!("Failed to finalize zip archive: {e}"))?;
    Ok(cursor.into_inner())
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

    let profiles: [&str; 2] = if cfg!(debug_assertions) {
        ["debug", "release"]
    } else {
        ["release", "debug"]
    };

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let sibling = exe_dir.join(bin_name);
            if sibling.is_file() {
                return sibling;
            }
            // Check workspace target/{debug,release} by walking ancestors from exe_dir
            for ancestor in exe_dir.ancestors() {
                for profile in profiles {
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
            for profile in profiles {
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
            page_break_before: false,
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
    let builds_dir_str = builds_dir().to_string_lossy().to_string();
    let tectonic_cache_dir_str = cache_dir.to_string_lossy().to_string();

    match discover_tex_engine() {
        Some((engine, path)) => EngineStatus {
            available: true,
            engine_name: Some(engine.name().to_string()),
            engine_path: Some(path.to_string_lossy().to_string()),
            cache_warm,
            builds_dir: builds_dir_str,
            tectonic_cache_dir: tectonic_cache_dir_str,
        },
        None => EngineStatus {
            available: false,
            engine_name: None,
            engine_path: None,
            cache_warm,
            builds_dir: builds_dir_str,
            tectonic_cache_dir: tectonic_cache_dir_str,
        },
    }
}

#[tauri::command]
fn get_app_settings() -> AppSettings {
    load_settings()
}

#[tauri::command]
fn save_app_settings(settings: AppSettings) -> Result<EngineStatus, String> {
    save_settings(&settings).map_err(|e| format!("Failed to save settings: {e}"))?;
    Ok(get_engine_status())
}

#[tauri::command]
fn clear_build_cache_cmd() -> Result<usize, String> {
    clear_build_cache().map_err(|e| format!("Failed to clear build cache: {e}"))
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
fn get_mcp_server_status(
    state: tauri::State<'_, McpServerState>,
) -> Result<McpServerStatus, String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|_| "MCP server state lock poisoned".to_string())?;
    Ok(McpServerState::status_from_guard(&mut guard))
}

#[tauri::command]
fn start_mcp_server(
    state: tauri::State<'_, McpServerState>,
    port: Option<u16>,
) -> Result<McpServerStatus, String> {
    // Persist master MCP access enabled = true (allows both stdio and HTTP)
    let mut settings = load_settings();
    if !settings.mcp_enabled {
        settings.mcp_enabled = true;
        save_settings(&settings).map_err(|e| format!("Failed to save MCP setting: {e}"))?;
    }

    let mut guard = state
        .0
        .lock()
        .map_err(|_| "MCP server state lock poisoned".to_string())?;

    // If HTTP server is already running (managed or external), return synced status
    let current = McpServerState::status_from_guard(&mut guard);
    if current.running {
        return Ok(current);
    }

    let binary_path = resolve_mcp_binary_path();
    if !binary_path.is_file() {
        // stdio is enabled in settings, return status so UI reflects binary missing cleanly
        return Ok(McpServerState::status_from_guard(&mut guard));
    }

    let port = port.unwrap_or(DEFAULT_MCP_HTTP_PORT);
    let token = uuid::Uuid::new_v4().to_string();
    let data_dir = app_data_dir();

    let mut cmd = Command::new(&binary_path);
    cmd.arg("--http")
        .arg(port.to_string())
        .arg("--token")
        .arg(&token)
        .env("DMW_DATA_DIR", &data_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start dmw-mcp server: {e}"))?;

    // Briefly wait to verify the process did not immediately exit (e.g. port in use)
    std::thread::sleep(Duration::from_millis(180));
    match child.try_wait() {
        Ok(Some(status)) => {
            return Err(format!(
                "dmw-mcp exited immediately with status {status}. Port {port} may already be in use."
            ));
        }
        Ok(None) => {}
        Err(e) => {
            let _ = child.kill();
            return Err(format!("Failed to check dmw-mcp status: {e}"));
        }
    }

    *guard = Some(RunningMcpServer { child, port, token });
    Ok(McpServerState::status_from_guard(&mut guard))
}

#[tauri::command]
fn stop_mcp_server(state: tauri::State<'_, McpServerState>) -> Result<McpServerStatus, String> {
    // Persist master MCP access enabled = false (blocks BOTH stdio and HTTP)
    let mut settings = load_settings();
    if settings.mcp_enabled {
        settings.mcp_enabled = false;
        save_settings(&settings).map_err(|e| format!("Failed to save MCP setting: {e}"))?;
    }

    let mut guard = state
        .0
        .lock()
        .map_err(|_| "MCP server state lock poisoned".to_string())?;
    McpServerState::stop_locked(&mut guard);
    Ok(McpServerState::status_from_guard(&mut guard))
}

#[tauri::command]
fn test_mcp_connection_cmd(state: tauri::State<'_, McpServerState>) -> Result<bool, String> {
    let port = {
        let guard = state
            .0
            .lock()
            .map_err(|_| "MCP server state lock poisoned".to_string())?;
        guard
            .as_ref()
            .map(|s| s.port)
            .unwrap_or(DEFAULT_MCP_HTTP_PORT)
    };
    Ok(check_http_health(port))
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

#[tauri::command]
async fn export_both_pdfs_cmd(
    doc: WorksheetDocument,
    answer_key_mode: ExportMode,
    interactive_forms: bool,
    output_dir: String,
) -> Result<ExportBothResult, String> {
    let out_dir = PathBuf::from(&output_dir);
    std::fs::create_dir_all(&out_dir)
        .map_err(|e| format!("Failed to create output directory: {e}"))?;

    let slug = slugify_title(&doc.metadata.title);
    let student_dest = out_dir.join(format!("{slug}-student.pdf"));
    let answer_key_dest = out_dir.join(format!("{slug}-answer-key.pdf"));

    let doc_student = doc.clone();
    let student_result = tauri::async_runtime::spawn_blocking(move || {
        compile_worksheet(&doc_student, ExportMode::Student, Some(interactive_forms))
    })
    .await
    .map_err(|e| format!("Student PDF compilation task failed: {e}"))?;

    if !student_result.ok {
        return Err(format!(
            "Student PDF failed: {}",
            compile_error_summary(&student_result)
        ));
    }

    let student_compiled = student_result
        .pdf_path
        .ok_or_else(|| "Student compiled PDF path missing from result.".to_string())?;
    std::fs::copy(Path::new(&student_compiled), &student_dest)
        .map_err(|e| format!("Failed to copy Student PDF to destination: {e}"))?;

    let doc_key = doc;
    let key_result = tauri::async_runtime::spawn_blocking(move || {
        compile_worksheet(&doc_key, answer_key_mode, Some(false))
    })
    .await
    .map_err(|e| format!("Answer Key PDF compilation task failed: {e}"))?;

    if !key_result.ok {
        return Err(format!(
            "Answer Key PDF failed: {}",
            compile_error_summary(&key_result)
        ));
    }

    let key_compiled = key_result
        .pdf_path
        .ok_or_else(|| "Answer Key compiled PDF path missing from result.".to_string())?;
    std::fs::copy(Path::new(&key_compiled), &answer_key_dest)
        .map_err(|e| format!("Failed to copy Answer Key PDF to destination: {e}"))?;

    Ok(ExportBothResult {
        student_pdf_path: student_dest.to_string_lossy().to_string(),
        answer_key_pdf_path: answer_key_dest.to_string_lossy().to_string(),
    })
}

#[tauri::command]
async fn export_zip_bundle_cmd(
    doc: WorksheetDocument,
    mode: ExportMode,
    interactive_forms: bool,
    destination_path: String,
) -> Result<String, String> {
    let dest = PathBuf::from(&destination_path);
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create destination directory: {e}"))?;
        }
    }

    let bytes = tauri::async_runtime::spawn_blocking(move || {
        let assets_root = assets_dir();
        build_zip_bundle_bytes(&doc, mode, interactive_forms, Some(&assets_root))
    })
    .await
    .map_err(|e| format!("Zip bundle task failed: {e}"))??;

    std::fs::write(&dest, bytes).map_err(|e| format!("Failed to write .zip bundle: {e}"))?;

    Ok(destination_path)
}

pub fn parse_and_prepare_imported_doc<F>(
    raw_json: &str,
    id_exists: F,
) -> Result<WorksheetDocument, String>
where
    F: FnOnce(&str) -> bool,
{
    let mut doc: WorksheetDocument =
        serde_json::from_str(raw_json).map_err(|e| format!("Invalid .dmw.json file: {e}"))?;

    let diags = validate_worksheet(&doc);
    if has_errors(&diags) {
        let summary = diags
            .iter()
            .filter(|d| d.severity == DiagnosticSeverity::Error)
            .map(|d| d.message.as_str())
            .collect::<Vec<_>>()
            .join("; ");
        return Err(format!("Imported worksheet failed validation: {summary}"));
    }

    if doc.id.trim().is_empty() || id_exists(&doc.id) {
        let now = chrono::Utc::now();
        doc.id = format!("ws_{}", uuid::Uuid::new_v4().simple());
        doc.revision = 1;
        doc.created_at = now;
        doc.updated_at = now;
    }

    Ok(doc)
}

#[tauri::command]
fn export_dmw_json_cmd(doc: WorksheetDocument, destination_path: String) -> Result<String, String> {
    let dest = PathBuf::from(&destination_path);
    if let Some(parent) = dest.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create destination directory: {e}"))?;
        }
    }

    let json_source = serde_json::to_string_pretty(&doc)
        .map_err(|e| format!("Failed to serialize worksheet JSON: {e}"))?;
    std::fs::write(&dest, json_source)
        .map_err(|e| format!("Failed to write .dmw.json file: {e}"))?;

    Ok(destination_path)
}

#[tauri::command]
fn import_dmw_json_cmd(source_path: String) -> Result<WorksheetDocument, String> {
    let raw_json = std::fs::read_to_string(&source_path)
        .map_err(|e| format!("Failed to read worksheet file '{source_path}': {e}"))?;
    let repo = open_repo()?;
    let doc = parse_and_prepare_imported_doc(&raw_json, |id| repo.get(id).is_ok())?;
    repo.create(&doc).map_err(|e| e.to_string())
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
        .manage(McpServerState::default())
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            get_engine_status,
            get_app_settings,
            save_app_settings,
            clear_build_cache_cmd,
            get_mcp_config_info,
            get_mcp_server_status,
            start_mcp_server,
            stop_mcp_server,
            test_mcp_connection_cmd,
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
            export_both_pdfs_cmd,
            export_zip_bundle_cmd,
            export_dmw_json_cmd,
            import_dmw_json_cmd,
        ])
        .build(tauri::generate_context!())
        .expect("error while building DailyMasteryWorksheet")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                if let Some(state) = app_handle.try_state::<McpServerState>() {
                    if let Ok(mut guard) = state.0.lock() {
                        McpServerState::stop_locked(&mut guard);
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_doc() -> WorksheetDocument {
        WorksheetDocument::new(
            WorksheetMetadata {
                title: "Derivative Mastery".to_string(),
                subtitle: None,
                subject: "Calculus".to_string(),
                tags: vec!["calculus".to_string()],
                author: None,
                date: None,
                show_student_header: true,
                duration: Some("20 min".to_string()),
                instructions: None,
                header_left: None,
                header_center: None,
                header_right: None,
                footer_left: None,
                footer_center: None,
                footer_right: None,
            },
            None,
            starter_blocks(),
        )
    }

    #[test]
    fn build_zip_bundle_bytes_contains_tex_json_and_assets() {
        let doc = sample_doc();
        let temp_root = std::env::temp_dir().join(format!("dmw_zip_test_{}", doc.id));
        let doc_assets = temp_root.join(&doc.id);
        std::fs::create_dir_all(&doc_assets).expect("create temp assets dir");
        std::fs::write(doc_assets.join("diagram.svg"), b"<svg></svg>").expect("write dummy asset");

        let bytes = build_zip_bundle_bytes(&doc, ExportMode::Student, true, Some(&temp_root))
            .expect("build zip bundle");

        let _ = std::fs::remove_dir_all(&temp_root);

        let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).expect("open zip archive");

        let mut tex_content = String::new();
        archive
            .by_name("worksheet.tex")
            .expect("worksheet.tex present")
            .read_to_string(&mut tex_content)
            .expect("read worksheet.tex");
        assert!(tex_content.contains("\\documentclass"));
        assert!(tex_content.contains("\\end{document}"));

        let mut json_content = String::new();
        archive
            .by_name("worksheet.dmw.json")
            .expect("worksheet.dmw.json present")
            .read_to_string(&mut json_content)
            .expect("read worksheet.dmw.json");
        let parsed: WorksheetDocument =
            serde_json::from_str(&json_content).expect("valid worksheet json");
        assert_eq!(parsed.id, doc.id);
        assert_eq!(parsed.metadata.title, "Derivative Mastery");

        let mut asset_content = Vec::new();
        archive
            .by_name("assets/diagram.svg")
            .expect("assets/diagram.svg present")
            .read_to_end(&mut asset_content)
            .expect("read asset");
        assert_eq!(asset_content, b"<svg></svg>");
    }

    #[test]
    fn parse_and_prepare_imported_doc_accepts_valid_json() {
        let doc = sample_doc();
        let raw = serde_json::to_string_pretty(&doc).expect("serialize sample doc");

        let imported =
            parse_and_prepare_imported_doc(&raw, |_| false).expect("valid import should succeed");
        assert_eq!(imported.id, doc.id);
        assert_eq!(imported.revision, doc.revision);
        assert_eq!(imported.metadata.title, doc.metadata.title);
        assert_eq!(imported.blocks.len(), doc.blocks.len());
    }

    #[test]
    fn parse_and_prepare_imported_doc_rekeys_on_id_collision() {
        let mut doc = sample_doc();
        doc.revision = 7;
        let original_id = doc.id.clone();
        let raw = serde_json::to_string_pretty(&doc).expect("serialize sample doc");

        let imported = parse_and_prepare_imported_doc(&raw, |id| id == original_id)
            .expect("colliding import should re-key");
        assert_ne!(imported.id, original_id);
        assert!(imported.id.starts_with("ws_"));
        assert_eq!(imported.revision, 1);
        assert_eq!(imported.created_at, imported.updated_at);
        assert_eq!(imported.metadata.title, doc.metadata.title);
        assert_eq!(imported.blocks.len(), doc.blocks.len());
    }

    #[test]
    fn parse_and_prepare_imported_doc_rejects_invalid_json_and_forbidden_latex() {
        let invalid_err = parse_and_prepare_imported_doc("{ not valid json", |_| false)
            .expect_err("invalid json should be rejected");
        assert!(invalid_err.contains("Invalid .dmw.json file"));

        let mut unsafe_doc = sample_doc();
        unsafe_doc.metadata.title = r"Unsafe \write18{rm -rf /}".to_string();
        let unsafe_raw = serde_json::to_string(&unsafe_doc).expect("serialize unsafe doc");
        let validation_err = parse_and_prepare_imported_doc(&unsafe_raw, |_| false)
            .expect_err("forbidden latex primitive should be rejected");
        assert!(validation_err.contains("Imported worksheet failed validation"));
    }
}
