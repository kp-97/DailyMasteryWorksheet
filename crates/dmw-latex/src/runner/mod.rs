mod cache;
mod diagnostics;
mod discovery;
mod process;
#[cfg(test)]
mod tests;

use dmw_core::paths::{builds_dir, tectonic_cache_dir};
use dmw_core::schema::{Diagnostic, DiagnosticSeverity, ExportMode, WorksheetDocument};
use dmw_core::validate::{has_errors, validate_worksheet};
use serde::{Deserialize, Serialize};

use crate::assets::{compute_assets_fingerprint, stage_worksheet_assets};
use crate::template::render_worksheet_latex;

use cache::compute_content_hash;
use process::{run_tex_subprocess, DEFAULT_COLD_WARMUP_TIMEOUT_SECS, DEFAULT_WARM_TIMEOUT_SECS};

pub use cache::clear_build_cache;
pub use diagnostics::{
    find_block_for_tex_line, inspect_pdf_metadata, parse_tex_log_to_diagnostics,
};
pub use discovery::{discover_tex_engine, discover_tex_engine_with_settings, TeXEngine};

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

    let assets_fp = compute_assets_fingerprint(doc);
    let hash = compute_content_hash(&tex_source, &assets_fp);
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

    let asset_diags = stage_worksheet_assets(doc, tmp_dir.path());
    if !asset_diags.is_empty() {
        diagnostics.extend(asset_diags);
        if has_errors(&diagnostics) {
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
