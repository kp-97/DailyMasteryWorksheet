mod blocks;

use dmw_core::schema::{Alignment, ExportMode, PaperSize, WorksheetDocument};
use minijinja::{context, Environment};
use thiserror::Error;

use crate::escape::escape_latex_math_aware;

#[derive(Debug, Error)]
pub enum TemplateError {
    #[error("Template rendering failed: {0}")]
    Render(#[from] minijinja::Error),
}

const CLEAN_MASTERY_TEMPLATE: &str = include_str!("../../templates/clean_mastery.tex");

/// Renders a canonical `WorksheetDocument` into deterministic, clean,
/// print-ready LaTeX source with `% @dmw:block_start` error-mapping tags.
pub fn render_worksheet_latex(
    doc: &WorksheetDocument,
    mode: ExportMode,
    interactive_forms_override: Option<bool>,
) -> Result<String, TemplateError> {
    let is_student_mode = mode == ExportMode::Student;
    let is_answers_only_mode = mode == ExportMode::AnswerKeyAppendix;
    let enable_forms =
        is_student_mode && interactive_forms_override.unwrap_or(doc.layout.interactive_forms);

    let paper_opt = match doc.layout.paper_size {
        PaperSize::A4 => "a4paper",
        PaperSize::Letter => "letterpaper",
    };

    let accent_hex = if doc.layout.print_grayscale_safe {
        "334155"
    } else {
        match doc.layout.accent_color.as_str() {
            "emerald" => "047857",
            "indigo" => "3730A3",
            _ => "1E3A5F",
        }
    };

    let (body_latex, appendix_latex) =
        blocks::render_blocks(doc, mode, is_student_mode, enable_forms);

    let mode_label = match mode {
        ExportMode::Student => "Student Worksheet",
        ExportMode::AnswerKeyInline => "Educator PDF (Inline Answers)",
        ExportMode::AnswerKeyAppendix => "Answers PDF",
    };

    let mut meta_parts = Vec::new();
    if !doc.metadata.subject.trim().is_empty() {
        meta_parts.push(escape_latex_math_aware(&doc.metadata.subject));
    }
    if let Some(d) = &doc.metadata.date {
        if !d.trim().is_empty() {
            meta_parts.push(escape_latex_math_aware(d));
        }
    }
    if !is_answers_only_mode {
        if let Some(dur) = &doc.metadata.duration {
            if !dur.trim().is_empty() {
                meta_parts.push(format!("Duration: {}", escape_latex_math_aware(dur)));
            }
        }
    }

    let header_left = doc
        .metadata
        .header_left
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_else(|| escape_latex_math_aware(&doc.metadata.title));
    let header_center = doc
        .metadata
        .header_center
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_default();
    let header_right = doc
        .metadata
        .header_right
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_else(|| mode_label.to_string());
    const PAGE_NUMBER_TEX: &str = r"Page \thepage\ of \pageref{LastPage}";
    let subject_fallback = escape_latex_math_aware(&doc.metadata.subject);
    let custom_footer_left = doc
        .metadata
        .footer_left
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware);
    let custom_footer_center = doc
        .metadata
        .footer_center
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware);
    let custom_footer_right = doc
        .metadata
        .footer_right
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware);

    let (footer_left, footer_center, footer_right) = match doc.layout.page_number_alignment {
        Alignment::Left => (
            custom_footer_left.unwrap_or_else(|| PAGE_NUMBER_TEX.to_string()),
            custom_footer_center.unwrap_or_default(),
            custom_footer_right.unwrap_or(subject_fallback),
        ),
        Alignment::Center => (
            custom_footer_left.unwrap_or(subject_fallback),
            custom_footer_center.unwrap_or_else(|| PAGE_NUMBER_TEX.to_string()),
            custom_footer_right.unwrap_or_default(),
        ),
        Alignment::Right => (
            custom_footer_left.unwrap_or(subject_fallback),
            custom_footer_center.unwrap_or_default(),
            custom_footer_right.unwrap_or_else(|| PAGE_NUMBER_TEX.to_string()),
        ),
    };

    let title_tex = if doc.metadata.title.trim().is_empty() {
        None
    } else {
        Some(escape_latex_math_aware(&doc.metadata.title))
    };
    let subtitle_tex = doc
        .metadata
        .subtitle
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware);
    let meta_line = if meta_parts.is_empty() {
        None
    } else {
        Some(meta_parts.join(" $\\cdot$ "))
    };
    let has_header_block = title_tex.is_some() || subtitle_tex.is_some() || meta_line.is_some();

    let mut env = Environment::new();
    env.add_template("clean_mastery", CLEAN_MASTERY_TEMPLATE)?;
    let tmpl = env.get_template("clean_mastery")?;
    let rendered = tmpl.render(context! {
        font_size_pt => doc.layout.font_size_pt,
        paper_opt => paper_opt,
        margin_mm => doc.layout.margin_mm.max(12),
        accent_hex => accent_hex,
        header_left => header_left,
        header_center => header_center,
        header_right => header_right,
        footer_left => footer_left,
        footer_center => footer_center,
        footer_right => footer_right,
        has_header_block => has_header_block,
        title => title_tex,
        subtitle => subtitle_tex,
        meta_line => meta_line,
        show_student_header => doc.metadata.show_student_header,
        is_student_mode => is_student_mode,
        is_answers_only_mode => is_answers_only_mode,
        enable_forms => enable_forms,
        instructions => if mode == ExportMode::AnswerKeyAppendix {
            None
        } else {
            doc.metadata
                .instructions
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .map(escape_latex_math_aware)
        },
        body_latex => body_latex,
        appendix_latex => if appendix_latex.is_empty() { None } else { Some(appendix_latex) },
    })?;

    Ok(rendered)
}
