mod answers;
mod blocks;
mod diagrams;

use dmw_core::schema::{
    Alignment, Block, ExportMode, LayoutPreset, PaperSize, StudentHeaderField, WorksheetDocument,
};
use minijinja::{context, Environment};
use thiserror::Error;

use crate::escape::{escape_latex_math_aware, sanitize_field_name};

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

    let preset = doc.layout.preset;
    let is_compact_drill = preset == LayoutPreset::CompactDrill;
    let is_exam_sheet = preset == LayoutPreset::ExamSheet;

    let effective_margin_mm = match preset {
        LayoutPreset::CleanMastery => doc.layout.margin_mm.max(12),
        LayoutPreset::CompactDrill => doc.layout.margin_mm.clamp(11, 13),
        LayoutPreset::ExamSheet => doc.layout.margin_mm.max(16),
    };
    let parskip_pt: u8 = if is_compact_drill { 3 } else { 6 };
    let box_pad_v_pt: u8 = if is_compact_drill { 3 } else { 6 };
    let total_points: u32 = doc
        .blocks
        .iter()
        .filter_map(|b| match b {
            Block::Question(q) => q.points.map(u32::from),
            _ => None,
        })
        .sum();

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

    let student_header_latex = if doc.metadata.show_student_header && is_student_mode {
        render_student_header_fields(&doc.layout.student_header_fields, enable_forms)
    } else {
        None
    };

    let mut env = Environment::new();
    env.add_template("clean_mastery", CLEAN_MASTERY_TEMPLATE)?;
    let tmpl = env.get_template("clean_mastery")?;
    let rendered = tmpl.render(context! {
        font_size_pt => doc.layout.font_size_pt,
        paper_opt => paper_opt,
        margin_mm => effective_margin_mm,
        parskip_pt => parskip_pt,
        box_pad_v_pt => box_pad_v_pt,
        is_compact_drill => is_compact_drill,
        is_exam_sheet => is_exam_sheet,
        total_points => total_points,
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
        student_header_latex => student_header_latex,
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

fn render_student_header_fields(
    fields: &[StudentHeaderField],
    enable_forms: bool,
) -> Option<String> {
    let active: Vec<&StudentHeaderField> = fields
        .iter()
        .filter(|f| f.enabled && !f.label.trim().is_empty())
        .collect();
    if active.is_empty() {
        return None;
    }

    let mut out = String::from("\\vspace{4pt}\n");
    for (row_idx, row) in active.chunks(3).enumerate() {
        if row_idx > 0 {
            out.push_str("\\vspace{6pt}\n");
        }
        let mut col_spec = String::from("@{}");
        for i in 0..row.len() {
            if i > 0 {
                col_spec.push_str("@{\\hspace{16pt}}");
            }
            col_spec.push_str("l@{\\hspace{6pt}}l");
        }
        col_spec.push_str("@{}");

        out.push_str("\\noindent\n");
        out.push_str(&format!("\\begin{{tabular}}{{{col_spec}}}\n"));
        for (i, field) in row.iter().enumerate() {
            if i > 0 {
                out.push_str(" &\n");
            }
            let width = match field.id.as_str() {
                "name" => "5.4cm",
                "date" => "2.8cm",
                "class" => "2.6cm",
                _ => "3.2cm",
            };
            let escaped_label = escape_latex_math_aware(field.label.trim());
            let field_name = format!("student_{}", sanitize_field_name(&field.id));
            let input_tex = if enable_forms {
                format!(
                    "\\underline{{\\TextField[name={field_name},width={width},height=0.48cm,borderwidth=0,charsize=10pt]{{}}}}"
                )
            } else {
                format!("\\rule{{{width}}}{{0.5pt}}")
            };
            out.push_str(&format!("\\textbf{{{escaped_label}:}} & {input_tex}"));
        }
        out.push_str("\n\\end{tabular}\n");
    }
    out.push_str("\\vspace{4pt}\n");
    Some(out)
}
