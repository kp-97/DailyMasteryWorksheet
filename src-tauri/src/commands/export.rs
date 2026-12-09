use std::io::{Cursor, Write as _};
use std::path::{Path, PathBuf};

use base64::Engine as _;
use dmw_core::paths::assets_dir;
use dmw_core::schema::{Diagnostic, DiagnosticSeverity, ExportMode, WorksheetDocument};
use dmw_core::validate::{has_errors, validate_worksheet};
use dmw_latex::runner::{compile_worksheet, CompileResult};
use dmw_latex::template::render_worksheet_latex;
use dmw_latex::workspace_files::{sync_compiled_outputs, sync_worksheet_tex};

use crate::commands::worksheets::open_repo;
use crate::models::{CompiledPreview, ExportBothResult};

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
pub(crate) fn validate_worksheet_cmd(doc: WorksheetDocument) -> Vec<Diagnostic> {
    validate_worksheet(&doc)
}

#[tauri::command]
pub(crate) async fn compile_worksheet_cmd(
    doc: WorksheetDocument,
    mode: ExportMode,
    interactive_forms: Option<bool>,
) -> CompiledPreview {
    let doc_for_sync = doc.clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        let res = compile_worksheet(&doc, mode, interactive_forms);
        if let Ok(repo) = open_repo() {
            sync_compiled_outputs(&repo, &doc_for_sync, mode, &res);
        }
        res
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
pub(crate) async fn export_worksheet_cmd(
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
pub(crate) async fn export_both_pdfs_cmd(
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
pub(crate) async fn export_zip_bundle_cmd(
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

#[tauri::command]
pub(crate) fn export_dmw_json_cmd(
    doc: WorksheetDocument,
    destination_path: String,
) -> Result<String, String> {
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
pub(crate) fn import_dmw_json_cmd(source_path: String) -> Result<WorksheetDocument, String> {
    let raw_json = std::fs::read_to_string(&source_path)
        .map_err(|e| format!("Failed to read worksheet file '{source_path}': {e}"))?;
    let repo = open_repo()?;
    let doc = parse_and_prepare_imported_doc(&raw_json, |id| repo.get(id).is_ok())?;
    let created = repo.create(&doc).map_err(|e| e.to_string())?;
    sync_worksheet_tex(&repo, &created);
    Ok(created)
}
