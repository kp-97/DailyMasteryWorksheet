use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use dmw_core::paths::{builds_dir, tectonic_cache_dir};
use dmw_core::schema::{Diagnostic, DiagnosticSeverity, ExportMode, WorksheetDocument};
use dmw_core::validate::{has_errors, validate_worksheet};
use regex::Regex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::template::render_worksheet_latex;

const DEFAULT_WARM_TIMEOUT_SECS: u64 = 30;
const DEFAULT_COLD_WARMUP_TIMEOUT_SECS: u64 = 180;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompileResult {
    pub ok: bool,
    pub tex_path: Option<String>,
    pub pdf_path: Option<String>,
    pub tex_source: String,
    pub page_count: Option<usize>,
    pub acroform_field_count: usize,
    pub engine_used: Option<String>,
    pub cached: bool,
    pub diagnostics: Vec<Diagnostic>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TeXEngine {
    Tectonic,
    XeLaTeX,
    LuaLaTeX,
}

impl TeXEngine {
    pub fn name(&self) -> &'static str {
        match self {
            TeXEngine::Tectonic => "tectonic",
            TeXEngine::XeLaTeX => "xelatex",
            TeXEngine::LuaLaTeX => "lualatex",
        }
    }
}

/// Resolves the best available LaTeX engine binary:
/// 1. `DMW_TECTONIC_PATH` env var
/// 2. Bundled sidecar next to the current executable
/// 3. `tectonic` on `PATH`
/// 4. Fallback `xelatex` or `lualatex` on `PATH`
pub fn discover_tex_engine() -> Option<(TeXEngine, PathBuf)> {
    if let Ok(custom) = std::env::var("DMW_TECTONIC_PATH") {
        let p = PathBuf::from(custom);
        if p.is_file() {
            return Some((TeXEngine::Tectonic, p));
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidates = [
                "tectonic.exe",
                "tectonic",
                "tectonic-x86_64-pc-windows-msvc.exe",
                "tectonic-aarch64-apple-darwin",
                "tectonic-x86_64-apple-darwin",
                "tectonic-x86_64-unknown-linux-gnu",
            ];
            for name in candidates {
                let p = dir.join(name);
                if p.is_file() {
                    return Some((TeXEngine::Tectonic, p));
                }
            }
        }
    }

    for (engine, bin) in [
        (TeXEngine::Tectonic, "tectonic"),
        (TeXEngine::XeLaTeX, "xelatex"),
        (TeXEngine::LuaLaTeX, "lualatex"),
    ] {
        if let Some(found) = find_on_path(bin) {
            return Some((engine, found));
        }
    }

    None
}

fn find_on_path(bin: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let direct = dir.join(bin);
        if direct.is_file() {
            return Some(direct);
        }
        #[cfg(windows)]
        {
            let with_exe = dir.join(format!("{bin}.exe"));
            if with_exe.is_file() {
                return Some(with_exe);
            }
        }
    }
    None
}

/// Validates, generates `.tex`, and compiles to PDF (using SHA-256 build cache).
pub fn compile_worksheet(
    doc: &WorksheetDocument,
    mode: ExportMode,
    interactive_forms: Option<bool>,
) -> CompileResult {
    let mut diagnostics = validate_worksheet(doc);
    if has_errors(&diagnostics) {
        return CompileResult {
            ok: false,
            tex_path: None,
            pdf_path: None,
            tex_source: String::new(),
            page_count: None,
            acroform_field_count: 0,
            engine_used: None,
            cached: false,
            diagnostics,
        };
    }

    let tex_source = match render_worksheet_latex(doc, mode, interactive_forms) {
        Ok(s) => s,
        Err(err) => {
            diagnostics.push(Diagnostic {
                block_id: None,
                severity: DiagnosticSeverity::Error,
                message: format!("LaTeX template error: {err}"),
                tex_line: None,
                hint: None,
            });
            return CompileResult {
                ok: false,
                tex_path: None,
                pdf_path: None,
                tex_source: String::new(),
                page_count: None,
                acroform_field_count: 0,
                engine_used: None,
                cached: false,
                diagnostics,
            };
        }
    };

    let hash = compute_content_hash(&tex_source);
    let build_dir = builds_dir().join(&hash);
    if let Err(err) = std::fs::create_dir_all(&build_dir) {
        diagnostics.push(Diagnostic {
            block_id: None,
            severity: DiagnosticSeverity::Error,
            message: format!("Failed to create build directory: {err}"),
            tex_line: None,
            hint: None,
        });
        return CompileResult {
            ok: false,
            tex_path: None,
            pdf_path: None,
            tex_source,
            page_count: None,
            acroform_field_count: 0,
            engine_used: None,
            cached: false,
            diagnostics,
        };
    }

    let tex_path = build_dir.join("worksheet.tex");
    let pdf_path = build_dir.join("worksheet.pdf");
    if let Err(err) = std::fs::write(&tex_path, &tex_source) {
        diagnostics.push(Diagnostic {
            block_id: None,
            severity: DiagnosticSeverity::Error,
            message: format!("Failed to write worksheet.tex: {err}"),
            tex_line: None,
            hint: None,
        });
        return CompileResult {
            ok: false,
            tex_path: None,
            pdf_path: None,
            tex_source,
            page_count: None,
            acroform_field_count: 0,
            engine_used: None,
            cached: false,
            diagnostics,
        };
    }

    // Cache hit
    if pdf_path.is_file() {
        let (pages, fields) = inspect_pdf_metadata(&pdf_path);
        return CompileResult {
            ok: true,
            tex_path: Some(tex_path.to_string_lossy().to_string()),
            pdf_path: Some(pdf_path.to_string_lossy().to_string()),
            tex_source,
            page_count: pages,
            acroform_field_count: fields.len(),
            engine_used: Some("cache".to_string()),
            cached: true,
            diagnostics,
        };
    }

    let Some((engine, bin_path)) = discover_tex_engine() else {
        diagnostics.push(Diagnostic {
            block_id: None,
            severity: DiagnosticSeverity::Error,
            message: "No LaTeX engine found (tectonic, xelatex, or lualatex).".to_string(),
            tex_line: None,
            hint: Some(
                "Install Tectonic or bundle the tectonic sidecar binary (or set DMW_TECTONIC_PATH)."
                    .to_string(),
            ),
        });
        return CompileResult {
            ok: false,
            tex_path: Some(tex_path.to_string_lossy().to_string()),
            pdf_path: None,
            tex_source,
            page_count: None,
            acroform_field_count: 0,
            engine_used: None,
            cached: false,
            diagnostics,
        };
    };

    let tmp_dir = match tempfile::tempdir() {
        Ok(d) => d,
        Err(err) => {
            diagnostics.push(Diagnostic {
                block_id: None,
                severity: DiagnosticSeverity::Error,
                message: format!("Failed to create temp dir: {err}"),
                tex_line: None,
                hint: None,
            });
            return CompileResult {
                ok: false,
                tex_path: Some(tex_path.to_string_lossy().to_string()),
                pdf_path: None,
                tex_source,
                page_count: None,
                acroform_field_count: 0,
                engine_used: Some(engine.name().to_string()),
                cached: false,
                diagnostics,
            };
        }
    };

    let tmp_tex = tmp_dir.path().join("worksheet.tex");
    if let Err(err) = std::fs::write(&tmp_tex, &tex_source) {
        diagnostics.push(Diagnostic {
            block_id: None,
            severity: DiagnosticSeverity::Error,
            message: format!("Failed to stage worksheet.tex: {err}"),
            tex_line: None,
            hint: None,
        });
        return CompileResult {
            ok: false,
            tex_path: Some(tex_path.to_string_lossy().to_string()),
            pdf_path: None,
            tex_source,
            page_count: None,
            acroform_field_count: 0,
            engine_used: Some(engine.name().to_string()),
            cached: false,
            diagnostics,
        };
    }

    let cache_warm = tectonic_cache_dir()
        .read_dir()
        .map(|mut it| it.next().is_some())
        .unwrap_or(false);
    let default_timeout = if cache_warm {
        DEFAULT_WARM_TIMEOUT_SECS
    } else {
        DEFAULT_COLD_WARMUP_TIMEOUT_SECS
    };
    let timeout_secs = std::env::var("DMW_TEX_TIMEOUT_SECS")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(default_timeout);

    let run_out = run_tex_subprocess(engine, &bin_path, tmp_dir.path(), &tmp_tex, timeout_secs);
    match run_out {
        Ok((success, combined_log)) => {
            let _ = std::fs::write(build_dir.join("compile.log"), &combined_log);
            let tmp_pdf = tmp_dir.path().join("worksheet.pdf");
            if success && tmp_pdf.is_file() {
                if let Err(err) = std::fs::copy(&tmp_pdf, &pdf_path) {
                    diagnostics.push(Diagnostic {
                        block_id: None,
                        severity: DiagnosticSeverity::Error,
                        message: format!("Failed to copy compiled PDF to cache: {err}"),
                        tex_line: None,
                        hint: None,
                    });
                    return CompileResult {
                        ok: false,
                        tex_path: Some(tex_path.to_string_lossy().to_string()),
                        pdf_path: None,
                        tex_source,
                        page_count: None,
                        acroform_field_count: 0,
                        engine_used: Some(engine.name().to_string()),
                        cached: false,
                        diagnostics,
                    };
                }
                let (pages, fields) = inspect_pdf_metadata(&pdf_path);
                CompileResult {
                    ok: true,
                    tex_path: Some(tex_path.to_string_lossy().to_string()),
                    pdf_path: Some(pdf_path.to_string_lossy().to_string()),
                    tex_source,
                    page_count: pages,
                    acroform_field_count: fields.len(),
                    engine_used: Some(engine.name().to_string()),
                    cached: false,
                    diagnostics,
                }
            } else {
                let parsed = parse_tex_log_to_diagnostics(&combined_log, &tex_source);
                if parsed.is_empty() {
                    diagnostics.push(Diagnostic {
                        block_id: None,
                        severity: DiagnosticSeverity::Error,
                        message: format!(
                            "LaTeX compilation failed ({}). Check compile.log for details.",
                            engine.name()
                        ),
                        tex_line: None,
                        hint: None,
                    });
                } else {
                    diagnostics.extend(parsed);
                }
                CompileResult {
                    ok: false,
                    tex_path: Some(tex_path.to_string_lossy().to_string()),
                    pdf_path: None,
                    tex_source,
                    page_count: None,
                    acroform_field_count: 0,
                    engine_used: Some(engine.name().to_string()),
                    cached: false,
                    diagnostics,
                }
            }
        }
        Err(err_msg) => {
            diagnostics.push(Diagnostic {
                block_id: None,
                severity: DiagnosticSeverity::Error,
                message: err_msg,
                tex_line: None,
                hint: None,
            });
            CompileResult {
                ok: false,
                tex_path: Some(tex_path.to_string_lossy().to_string()),
                pdf_path: None,
                tex_source,
                page_count: None,
                acroform_field_count: 0,
                engine_used: Some(engine.name().to_string()),
                cached: false,
                diagnostics,
            }
        }
    }
}

fn run_tex_subprocess(
    engine: TeXEngine,
    bin_path: &Path,
    work_dir: &Path,
    tex_file: &Path,
    timeout_secs: u64,
) -> Result<(bool, String), String> {
    let mut cmd = Command::new(bin_path);
    cmd.current_dir(work_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    match engine {
        TeXEngine::Tectonic => {
            let cache_dir = tectonic_cache_dir();
            let _ = std::fs::create_dir_all(&cache_dir);
            cmd.env("TECTONIC_CACHE_DIR", &cache_dir);
            cmd.arg("-X")
                .arg("compile")
                .arg("--untrusted")
                .arg("--outdir")
                .arg(work_dir)
                .arg(tex_file);
        }
        TeXEngine::XeLaTeX | TeXEngine::LuaLaTeX => {
            cmd.arg("--no-shell-escape")
                .arg("-interaction=nonstopmode")
                .arg("-halt-on-error")
                .arg(format!("-output-directory={}", work_dir.display()))
                .arg(tex_file);
        }
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn {}: {e}", engine.name()))?;

    // Drain stdout and stderr concurrently to avoid OS pipe buffer deadlocks
    // (especially on Windows where pipe buffers are small and Tectonic logs verbose output).
    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();
    let stdout_handle = std::thread::spawn(move || {
        use std::io::Read;
        let mut buf = Vec::new();
        if let Some(mut s) = stdout_pipe {
            let _ = s.read_to_end(&mut buf);
        }
        buf
    });
    let stderr_handle = std::thread::spawn(move || {
        use std::io::Read;
        let mut buf = Vec::new();
        if let Some(mut s) = stderr_pipe {
            let _ = s.read_to_end(&mut buf);
        }
        buf
    });

    let start = Instant::now();
    let timeout = Duration::from_secs(timeout_secs);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let stdout_bytes = stdout_handle.join().unwrap_or_default();
                let stderr_bytes = stderr_handle.join().unwrap_or_default();
                let combined = format!(
                    "{}\n{}",
                    String::from_utf8_lossy(&stdout_bytes),
                    String::from_utf8_lossy(&stderr_bytes)
                );
                return Ok((status.success(), combined));
            }
            Ok(None) => {
                if start.elapsed() >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    let _ = stdout_handle.join();
                    let _ = stderr_handle.join();
                    return Err(format!(
                        "LaTeX compilation timed out after {timeout_secs}s and was terminated."
                    ));
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(e) => return Err(format!("Error waiting for TeX process: {e}")),
        }
    }
}

fn compute_content_hash(tex_source: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(tex_source.as_bytes());
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// Parses TeX log output and maps `l.<line>` error markers back to the
/// enclosing `% @dmw:block_start id=<id>` tag in `tex_source`.
pub fn parse_tex_log_to_diagnostics(log: &str, tex_source: &str) -> Vec<Diagnostic> {
    static LINE_RE: OnceLock<Regex> = OnceLock::new();
    let line_re = LINE_RE.get_or_init(|| Regex::new(r"^l\.(\d+)\s*(.*)$").unwrap());

    let lines: Vec<&str> = log.lines().collect();
    let mut diags = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        let trimmed = lines[i].trim();
        if let Some(msg) = trimmed.strip_prefix("! ") {
            let mut tex_line = None;
            for lookahead in lines.iter().skip(i + 1).take(6) {
                if let Some(caps) = line_re.captures(lookahead.trim()) {
                    tex_line = caps.get(1).and_then(|m| m.as_str().parse::<usize>().ok());
                    break;
                }
            }
            let block_id = tex_line.and_then(|ln| find_block_for_tex_line(tex_source, ln));
            let hint = block_id
                .as_ref()
                .map(|bid| format!("Check LaTeX math or TikZ syntax in block '{bid}'."));
            diags.push(Diagnostic {
                block_id,
                severity: DiagnosticSeverity::Error,
                message: msg.to_string(),
                tex_line,
                hint,
            });
        }
        i += 1;
    }

    diags
}

/// Maps a 1-based line number in generated `.tex` back to its enclosing block id.
pub fn find_block_for_tex_line(tex_source: &str, line_num: usize) -> Option<String> {
    let mut current_block: Option<String> = None;
    for (idx, line) in tex_source.lines().enumerate() {
        let one_based = idx + 1;
        if let Some(rest) = line.trim().strip_prefix("% @dmw:block_start id=") {
            let id = rest.split_whitespace().next().unwrap_or("");
            if !id.is_empty() {
                current_block = Some(id.to_string());
            }
        } else if line.trim().starts_with("% @dmw:block_end") && one_based < line_num {
            current_block = None;
        }
        if one_based >= line_num {
            return current_block;
        }
    }
    None
}

/// Reads page count and interactive AcroForm field names from a compiled PDF.
pub fn inspect_pdf_metadata(pdf_path: &Path) -> (Option<usize>, Vec<String>) {
    let Ok(doc) = lopdf::Document::load(pdf_path) else {
        return (None, Vec::new());
    };
    let page_count = Some(doc.get_pages().len());
    let mut field_names = Vec::new();
    for obj in doc.objects.values() {
        if let Ok(dict) = obj.as_dict() {
            if let Ok(subtype) = dict.get(b"Subtype").and_then(|v| v.as_name()) {
                if subtype == b"Widget" {
                    if let Ok(name_obj) = dict.get(b"T") {
                        if let Ok(bytes) = name_obj.as_str() {
                            field_names.push(String::from_utf8_lossy(bytes).to_string());
                        }
                    }
                }
            }
        }
    }
    (page_count, field_names)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_tex_error_line_to_exact_block_id() {
        let tex = "\
\\documentclass{article}
\\begin{document}
% @dmw:block_start id=q_03 type=question
Solve $\\frca{1}{2}$.
% @dmw:block_end id=q_03
\\end{document}
";
        let log = "\
! Undefined control sequence.
l.4 Solve $\\frca
                {1}{2}$.
";
        let diags = parse_tex_log_to_diagnostics(log, tex);
        assert_eq!(diags.len(), 1);
        assert_eq!(diags[0].block_id.as_deref(), Some("q_03"));
        assert_eq!(diags[0].tex_line, Some(4));
        assert!(diags[0].message.contains("Undefined control sequence"));
    }

    #[test]
    fn e2e_compiles_fillable_student_pdf_and_static_answer_key_when_tectonic_available() {
        if discover_tex_engine().is_none() {
            // Skip live compilation test on CI runners without Tectonic installed
            return;
        }
        use dmw_core::schema::{
            AnswerBlock, Block, DefinitionBlock, DiagramBlock, DiagramKind, Difficulty,
            QuestionBlock, WorksheetMetadata, WorkspaceConfig, WorkspaceKind,
        };

        let doc = WorksheetDocument::new(
            WorksheetMetadata {
                title: "Integration by Parts — Daily Mastery".to_string(),
                subtitle: Some("Calculus II".to_string()),
                subject: "Mathematics".to_string(),
                tags: vec!["calculus".to_string()],
                author: None,
                date: Some("2026-12-07".to_string()),
                show_student_header: true,
                duration: Some("20 min".to_string()),
                instructions: Some("Show all intermediate steps cleanly.".to_string()),
                header_left: None,
                header_center: None,
                header_right: None,
                footer_left: None,
                footer_center: None,
                footer_right: None,
            },
            None,
            vec![
                Block::Definition(DefinitionBlock {
                    id: "def_ibp".to_string(),
                    term: "Integration by Parts".to_string(),
                    statement: "$\\int u\\,dv = uv - \\int v\\,du$".to_string(),
                    intuition: Some("Derived from the product rule for derivatives.".to_string()),
                    notation: vec![],
                    page_break_before: false,
                }),
                Block::Question(QuestionBlock {
                    id: "q_01".to_string(),
                    prompt: "Evaluate $\\int x e^x\\,dx$.".to_string(),
                    parts: vec![],
                    difficulty: Some(Difficulty::Standard),
                    points: Some(4),
                    workspace: Some(WorkspaceConfig {
                        kind: WorkspaceKind::Blank,
                        height_mm: Some(30),
                        lines: None,
                    }),
                    fillable: true,
                    page_break_before: false,
                }),
                Block::Question(QuestionBlock {
                    id: "q_02".to_string(),
                    prompt: "State the derivative of $\\ln(x)$.".to_string(),
                    parts: vec![],
                    difficulty: Some(Difficulty::Foundational),
                    points: Some(2),
                    workspace: Some(WorkspaceConfig {
                        kind: WorkspaceKind::ShortAnswer,
                        height_mm: None,
                        lines: None,
                    }),
                    fillable: true,
                    page_break_before: false,
                }),
                Block::Diagram(DiagramBlock {
                    id: "diag_01".to_string(),
                    kind: DiagramKind::Tikz,
                    source: "\\begin{tikzpicture}\n\\draw[->] (-0.5,0) -- (3,0) node[right] {$x$};\n\\draw[->] (0,-0.5) -- (0,2.5) node[above] {$y$};\n\\draw[thick] (0,0) parabola (2,2);\n\\end{tikzpicture}".to_string(),
                    caption: Some("Sample parabola sketch.".to_string()),
                    alt_text: None,
                    width_fraction: 0.6,
                    alignment: dmw_core::schema::Alignment::Center,
                    page_break_before: false,
                }),
                Block::Answer(AnswerBlock {
                    id: "a_01".to_string(),
                    question_id: Some("q_01".to_string()),
                    final_answer: "$(x - 1)e^x + C$".to_string(),
                    steps: vec!["Let $u = x$, $dv = e^x\\,dx$.".to_string()],
                    notes: None,
                    page_break_before: false,
                }),
            ],
        );

        let student = compile_worksheet(&doc, ExportMode::Student, Some(true));
        assert!(student.ok, "Student PDF failed: {:?}", student.diagnostics);
        assert!(student.page_count.unwrap_or(0) >= 1);
        // Header (3 fields) + q_01_work + q_02_work = 5 interactive AcroForm fields
        assert!(
            student.acroform_field_count >= 5,
            "Expected >= 5 AcroForm fields, got {}",
            student.acroform_field_count
        );

        let answer_key = compile_worksheet(&doc, ExportMode::AnswerKeyInline, Some(true));
        assert!(
            answer_key.ok,
            "Answer Key PDF failed: {:?}",
            answer_key.diagnostics
        );
        assert_eq!(
            answer_key.acroform_field_count, 0,
            "Answer Key PDF must not contain fillable form fields"
        );
    }
}
