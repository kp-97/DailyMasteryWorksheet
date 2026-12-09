use std::path::Path;

use dmw_core::schema::{ExportMode, WorksheetDocument};
use dmw_core::storage::WorksheetRepository;
use dmw_core::validate::{has_errors, validate_worksheet};

use crate::runner::CompileResult;
use crate::template::render_worksheet_latex;

/// Renders and writes `<slug>.tex` beside `<slug>.dmw.json` in the mounted workspace
/// whenever the worksheet passes structural validation.
pub fn sync_worksheet_tex(repo: &WorksheetRepository, doc: &WorksheetDocument) {
    if has_errors(&validate_worksheet(doc)) {
        return;
    }
    let Ok(tex_source) = render_worksheet_latex(doc, ExportMode::Student, None) else {
        return;
    };
    if let Ok(tex_path) = repo.worksheet_companion_path(&doc.id, ".tex") {
        let _ = std::fs::write(tex_path, tex_source);
    }
}

/// Syncs rendered `.tex` and compiled `.pdf` outputs into the worksheet's mounted folder.
/// - `ExportMode::Student` writes `<slug>.tex` and `<slug>.pdf`.
/// - `ExportMode::AnswerKeyInline` writes `<slug>-educator.pdf` (and ensures `<slug>.tex` exists).
/// - `ExportMode::AnswerKeyAppendix` writes `<slug>-answers.pdf` (and ensures `<slug>.tex` exists).
pub fn sync_compiled_outputs(
    repo: &WorksheetRepository,
    doc: &WorksheetDocument,
    mode: ExportMode,
    result: &CompileResult,
) {
    if mode == ExportMode::Student && !result.tex_source.is_empty() {
        if let Ok(tex_path) = repo.worksheet_companion_path(&doc.id, ".tex") {
            let _ = std::fs::write(tex_path, &result.tex_source);
        }
    } else if let Ok(tex_path) = repo.worksheet_companion_path(&doc.id, ".tex") {
        if !tex_path.is_file() {
            sync_worksheet_tex(repo, doc);
        }
    }

    if !result.ok {
        return;
    }
    let Some(compiled_pdf) = result.pdf_path.as_deref() else {
        return;
    };
    let src = Path::new(compiled_pdf);
    if !src.is_file() {
        return;
    }

    let pdf_suffix = match mode {
        ExportMode::Student => ".pdf",
        ExportMode::AnswerKeyInline => "-educator.pdf",
        ExportMode::AnswerKeyAppendix => "-answers.pdf",
    };
    if let Ok(dest) = repo.worksheet_companion_path(&doc.id, pdf_suffix) {
        let _ = std::fs::copy(src, dest);
    }
}

/// Ensures every worksheet currently in the repository has an up-to-date `<slug>.tex`
/// in its mounted workspace folder (if missing).
pub fn sync_missing_workspace_tex(repo: &WorksheetRepository) {
    let Ok(summaries) = repo.list(None, None, None, None) else {
        return;
    };
    for item in summaries {
        if let Ok(tex_path) = repo.worksheet_companion_path(&item.id, ".tex") {
            if !tex_path.is_file() {
                if let Ok(doc) = repo.get(&item.id) {
                    sync_worksheet_tex(repo, &doc);
                }
            }
        }
    }
}
