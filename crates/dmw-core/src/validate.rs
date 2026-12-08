use std::collections::HashSet;
use std::sync::OnceLock;

use regex::Regex;

use crate::schema::{Block, Diagnostic, DiagnosticSeverity, DiagramKind, WorksheetDocument};

fn forbidden_latex_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"\\(write18|immediate|openin|openout|read|write|input|include|catcode|directlua|shellescape)\b",
        )
        .expect("valid forbidden latex regex")
    })
}

/// Validates a worksheet document for structural integrity, balanced math
/// delimiters, valid answer->question references, and forbidden LaTeX primitives.
pub fn validate_worksheet(doc: &WorksheetDocument) -> Vec<Diagnostic> {
    let mut diagnostics = Vec::new();

    if doc.metadata.title.trim().is_empty() {
        diagnostics.push(Diagnostic {
            block_id: None,
            severity: DiagnosticSeverity::Warning,
            message: "Worksheet metadata.title is empty.".to_string(),
            tex_line: None,
            hint: Some("Provide a descriptive title for the worksheet.".to_string()),
        });
    }

    if doc.layout.margin_mm < 12 {
        diagnostics.push(Diagnostic {
            block_id: None,
            severity: DiagnosticSeverity::Warning,
            message: format!(
                "layout.margin_mm ({}) is below 12mm and may clip on standard printers.",
                doc.layout.margin_mm
            ),
            tex_line: None,
            hint: Some("Use at least 18mm for print-safe margins.".to_string()),
        });
    }

    if !(9..=14).contains(&doc.layout.font_size_pt) {
        diagnostics.push(Diagnostic {
            block_id: None,
            severity: DiagnosticSeverity::Error,
            message: format!(
                "layout.font_size_pt ({}) must be between 9 and 14.",
                doc.layout.font_size_pt
            ),
            tex_line: None,
            hint: Some("Recommended sizes are 10, 11, or 12.".to_string()),
        });
    }

    check_text_safety(
        None,
        "metadata.title",
        &doc.metadata.title,
        &mut diagnostics,
    );
    if let Some(sub) = &doc.metadata.subtitle {
        check_text_safety(None, "metadata.subtitle", sub, &mut diagnostics);
    }
    if let Some(inst) = &doc.metadata.instructions {
        check_text_safety(None, "metadata.instructions", inst, &mut diagnostics);
    }
    if let Some(hl) = &doc.metadata.header_left {
        check_text_safety(None, "metadata.header_left", hl, &mut diagnostics);
    }
    if let Some(hc) = &doc.metadata.header_center {
        check_text_safety(None, "metadata.header_center", hc, &mut diagnostics);
    }
    if let Some(hr) = &doc.metadata.header_right {
        check_text_safety(None, "metadata.header_right", hr, &mut diagnostics);
    }
    if let Some(fl) = &doc.metadata.footer_left {
        check_text_safety(None, "metadata.footer_left", fl, &mut diagnostics);
    }
    if let Some(fc) = &doc.metadata.footer_center {
        check_text_safety(None, "metadata.footer_center", fc, &mut diagnostics);
    }
    if let Some(fr) = &doc.metadata.footer_right {
        check_text_safety(None, "metadata.footer_right", fr, &mut diagnostics);
    }

    let mut seen_ids = HashSet::new();
    let mut question_ids = HashSet::new();

    for block in &doc.blocks {
        let id = block.id();
        if id.trim().is_empty() {
            diagnostics.push(Diagnostic {
                block_id: None,
                severity: DiagnosticSeverity::Error,
                message: format!("A {} block has an empty id.", block.kind_name()),
                tex_line: None,
                hint: Some("Assign a unique non-empty block id (e.g. q_01).".to_string()),
            });
        } else if !seen_ids.insert(id.to_string()) {
            diagnostics.push(Diagnostic {
                block_id: Some(id.to_string()),
                severity: DiagnosticSeverity::Error,
                message: format!("Duplicate block id '{id}'."),
                tex_line: None,
                hint: Some("Every block in a worksheet must have a unique id.".to_string()),
            });
        }

        if let Block::Question(q) = block {
            question_ids.insert(q.id.as_str());
        }
    }

    for block in &doc.blocks {
        let bid = Some(block.id().to_string());
        match block {
            Block::Section(s) => {
                if s.title.trim().is_empty() {
                    diagnostics.push(Diagnostic {
                        block_id: bid.clone(),
                        severity: DiagnosticSeverity::Error,
                        message: "Section title cannot be empty.".to_string(),
                        tex_line: None,
                        hint: None,
                    });
                }
                check_text_safety(bid.as_deref(), "title", &s.title, &mut diagnostics);
                if let Some(desc) = &s.description {
                    check_text_safety(bid.as_deref(), "description", desc, &mut diagnostics);
                }
            }
            Block::Definition(d) => {
                if d.term.trim().is_empty() || d.statement.trim().is_empty() {
                    diagnostics.push(Diagnostic {
                        block_id: bid.clone(),
                        severity: DiagnosticSeverity::Error,
                        message: "Definition block requires both term and statement.".to_string(),
                        tex_line: None,
                        hint: None,
                    });
                }
                check_text_safety(bid.as_deref(), "term", &d.term, &mut diagnostics);
                check_text_safety(bid.as_deref(), "statement", &d.statement, &mut diagnostics);
                if let Some(int) = &d.intuition {
                    check_text_safety(bid.as_deref(), "intuition", int, &mut diagnostics);
                }
                for n in &d.notation {
                    check_text_safety(
                        bid.as_deref(),
                        "notation.symbol",
                        &n.symbol,
                        &mut diagnostics,
                    );
                    check_text_safety(
                        bid.as_deref(),
                        "notation.meaning",
                        &n.meaning,
                        &mut diagnostics,
                    );
                }
            }
            Block::Explanation(e) => {
                if e.title.trim().is_empty() || e.body.trim().is_empty() {
                    diagnostics.push(Diagnostic {
                        block_id: bid.clone(),
                        severity: DiagnosticSeverity::Error,
                        message: "Explanation block requires both title and body.".to_string(),
                        tex_line: None,
                        hint: None,
                    });
                }
                check_text_safety(bid.as_deref(), "title", &e.title, &mut diagnostics);
                check_text_safety(bid.as_deref(), "body", &e.body, &mut diagnostics);
                for step in &e.steps {
                    check_text_safety(bid.as_deref(), "steps", step, &mut diagnostics);
                }
                if let Some(c) = &e.callout {
                    check_text_safety(bid.as_deref(), "callout.text", &c.text, &mut diagnostics);
                }
            }
            Block::Question(q) => {
                if q.prompt.trim().is_empty() {
                    diagnostics.push(Diagnostic {
                        block_id: bid.clone(),
                        severity: DiagnosticSeverity::Error,
                        message: "Question prompt cannot be empty.".to_string(),
                        tex_line: None,
                        hint: None,
                    });
                }
                check_text_safety(bid.as_deref(), "prompt", &q.prompt, &mut diagnostics);
                for p in &q.parts {
                    check_text_safety(bid.as_deref(), "parts.prompt", &p.prompt, &mut diagnostics);
                }
            }
            Block::Answer(a) => {
                if a.final_answer.trim().is_empty() {
                    diagnostics.push(Diagnostic {
                        block_id: bid.clone(),
                        severity: DiagnosticSeverity::Error,
                        message: "Answer block requires a non-empty final_answer.".to_string(),
                        tex_line: None,
                        hint: None,
                    });
                }
                if let Some(qid) = &a.question_id {
                    if !question_ids.contains(qid.as_str()) {
                        diagnostics.push(Diagnostic {
                            block_id: bid.clone(),
                            severity: DiagnosticSeverity::Error,
                            message: format!("Answer references unknown question_id '{qid}'."),
                            tex_line: None,
                            hint: Some(
                                "Set question_id to an existing QuestionBlock id or omit it."
                                    .to_string(),
                            ),
                        });
                    }
                }
                check_text_safety(
                    bid.as_deref(),
                    "final_answer",
                    &a.final_answer,
                    &mut diagnostics,
                );
                for s in &a.steps {
                    check_text_safety(bid.as_deref(), "steps", s, &mut diagnostics);
                }
                if let Some(notes) = &a.notes {
                    check_text_safety(bid.as_deref(), "notes", notes, &mut diagnostics);
                }
            }
            Block::Diagram(dg) => {
                if dg.source.trim().is_empty() {
                    diagnostics.push(Diagnostic {
                        block_id: bid.clone(),
                        severity: DiagnosticSeverity::Error,
                        message: "Diagram source cannot be empty.".to_string(),
                        tex_line: None,
                        hint: None,
                    });
                }
                if !(0.2..=1.0).contains(&dg.width_fraction) {
                    diagnostics.push(Diagnostic {
                        block_id: bid.clone(),
                        severity: DiagnosticSeverity::Error,
                        message: format!(
                            "Diagram width_fraction ({}) must be between 0.2 and 1.0.",
                            dg.width_fraction
                        ),
                        tex_line: None,
                        hint: None,
                    });
                }
                match dg.kind {
                    DiagramKind::Tikz => {
                        check_forbidden_primitives(
                            bid.as_deref(),
                            "source",
                            &dg.source,
                            &mut diagnostics,
                        );
                    }
                    DiagramKind::Image | DiagramKind::Svg => {
                        if dg.source.contains("..")
                            || dg.source.starts_with('/')
                            || dg.source.contains(":\\")
                        {
                            diagnostics.push(Diagnostic {
                                block_id: bid.clone(),
                                severity: DiagnosticSeverity::Error,
                                message: "Diagram asset path must be relative and cannot contain '..'.".to_string(),
                                tex_line: None,
                                hint: Some("Store assets inside the worksheet asset folder and reference by filename.".to_string()),
                            });
                        }
                    }
                }
                if let Some(cap) = &dg.caption {
                    check_text_safety(bid.as_deref(), "caption", cap, &mut diagnostics);
                }
            }
        }
    }

    diagnostics
}

pub fn has_errors(diagnostics: &[Diagnostic]) -> bool {
    diagnostics
        .iter()
        .any(|d| d.severity == DiagnosticSeverity::Error)
}

fn check_text_safety(
    block_id: Option<&str>,
    field: &str,
    text: &str,
    diagnostics: &mut Vec<Diagnostic>,
) {
    check_forbidden_primitives(block_id, field, text, diagnostics);
    check_balanced_math(block_id, field, text, diagnostics);
}

fn check_forbidden_primitives(
    block_id: Option<&str>,
    field: &str,
    text: &str,
    diagnostics: &mut Vec<Diagnostic>,
) {
    if let Some(mat) = forbidden_latex_regex().find(text) {
        diagnostics.push(Diagnostic {
            block_id: block_id.map(str::to_string),
            severity: DiagnosticSeverity::Error,
            message: format!(
                "Forbidden LaTeX primitive '{}' in field '{}'.",
                mat.as_str(),
                field
            ),
            tex_line: None,
            hint: Some(
                "Remove file I/O, shell-escape, or catcode manipulation commands.".to_string(),
            ),
        });
    }
}

fn check_balanced_math(
    block_id: Option<&str>,
    field: &str,
    text: &str,
    diagnostics: &mut Vec<Diagnostic>,
) {
    let chars: Vec<char> = text.chars().collect();
    let mut i = 0;
    let mut in_inline_dollar = false;
    let mut in_display_dollar = false;
    let mut in_paren_math = false;
    let mut in_bracket_math = false;

    while i < chars.len() {
        let c = chars[i];
        if c == '\\' {
            if i + 1 < chars.len() {
                let next = chars[i + 1];
                match next {
                    '$' | '\\' => {
                        i += 2;
                        continue;
                    }
                    '(' => {
                        if in_paren_math {
                            diagnostics.push(math_err(
                                block_id,
                                field,
                                "Nested \\( without closing \\).",
                            ));
                            return;
                        }
                        in_paren_math = true;
                        i += 2;
                        continue;
                    }
                    ')' => {
                        if !in_paren_math {
                            diagnostics.push(math_err(block_id, field, "Unmatched \\) delimiter."));
                            return;
                        }
                        in_paren_math = false;
                        i += 2;
                        continue;
                    }
                    '[' => {
                        if in_bracket_math {
                            diagnostics.push(math_err(
                                block_id,
                                field,
                                "Nested \\[ without closing \\].",
                            ));
                            return;
                        }
                        in_bracket_math = true;
                        i += 2;
                        continue;
                    }
                    ']' => {
                        if !in_bracket_math {
                            diagnostics.push(math_err(block_id, field, "Unmatched \\] delimiter."));
                            return;
                        }
                        in_bracket_math = false;
                        i += 2;
                        continue;
                    }
                    _ => {}
                }
            }
            i += 1;
            continue;
        }

        if c == '$' {
            if i + 1 < chars.len() && chars[i + 1] == '$' {
                in_display_dollar = !in_display_dollar;
                i += 2;
                continue;
            } else if !in_display_dollar {
                in_inline_dollar = !in_inline_dollar;
            }
        }
        i += 1;
    }

    if in_inline_dollar || in_display_dollar || in_paren_math || in_bracket_math {
        diagnostics.push(math_err(
            block_id,
            field,
            "Unbalanced LaTeX math delimiter ($...$, $$...$$, \\(...\\), or \\[...\\]).",
        ));
    }
}

fn math_err(block_id: Option<&str>, field: &str, msg: &str) -> Diagnostic {
    Diagnostic {
        block_id: block_id.map(str::to_string),
        severity: DiagnosticSeverity::Error,
        message: format!("{msg} (in field '{field}')"),
        tex_line: None,
        hint: Some("Check that every opening math delimiter has a matching closing delimiter; escape literal currency as \\$.".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::schema::{AnswerBlock, QuestionBlock, WorksheetMetadata};

    fn sample_doc() -> WorksheetDocument {
        WorksheetDocument::new(
            WorksheetMetadata {
                title: "Calculus Drill".to_string(),
                subtitle: None,
                subject: "Mathematics".to_string(),
                tags: vec!["calculus".to_string()],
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
            vec![
                Block::Question(QuestionBlock {
                    id: "q_01".to_string(),
                    prompt: "Compute $\\int_0^1 x^2\\,dx$ for a \\$5 prize.".to_string(),
                    parts: vec![],
                    difficulty: None,
                    points: Some(4),
                    workspace: None,
                    fillable: true,
                    page_break_before: false,
                }),
                Block::Answer(AnswerBlock {
                    id: "a_01".to_string(),
                    question_id: Some("q_01".to_string()),
                    final_answer: "$\\frac{1}{3}$".to_string(),
                    steps: vec![],
                    notes: None,
                    page_break_before: false,
                }),
            ],
        )
    }

    #[test]
    fn valid_document_passes() {
        let diags = validate_worksheet(&sample_doc());
        assert!(!has_errors(&diags), "unexpected errors: {diags:?}");
    }

    #[test]
    fn catches_unbalanced_math() {
        let mut doc = sample_doc();
        if let Block::Question(q) = &mut doc.blocks[0] {
            q.prompt = "Compute $\\int x dx".to_string();
        }
        let diags = validate_worksheet(&doc);
        assert!(has_errors(&diags));
        assert_eq!(diags[0].block_id.as_deref(), Some("q_01"));
    }

    #[test]
    fn catches_forbidden_latex_primitive() {
        let mut doc = sample_doc();
        if let Block::Question(q) = &mut doc.blocks[0] {
            q.prompt = "Hack \\write18{calc}".to_string();
        }
        let diags = validate_worksheet(&doc);
        assert!(has_errors(&diags));
        assert_eq!(diags[0].block_id.as_deref(), Some("q_01"));
    }

    #[test]
    fn catches_broken_answer_reference() {
        let mut doc = sample_doc();
        if let Block::Answer(a) = &mut doc.blocks[1] {
            a.question_id = Some("q_999".to_string());
        }
        let diags = validate_worksheet(&doc);
        assert!(has_errors(&diags));
        assert_eq!(diags[0].block_id.as_deref(), Some("a_01"));
    }

    #[test]
    fn blank_worksheet_emits_warning_not_error() {
        let mut doc = sample_doc();
        doc.metadata.title = String::new();
        doc.metadata.subject = String::new();
        doc.blocks.clear();
        let diags = validate_worksheet(&doc);
        assert!(
            !has_errors(&diags),
            "blank worksheet should not have errors: {diags:?}"
        );
        assert_eq!(diags.len(), 1);
        assert_eq!(diags[0].severity, DiagnosticSeverity::Warning);
    }

    #[test]
    fn catches_unsafe_header_and_footer_fields() {
        let mut doc = sample_doc();
        doc.metadata.header_left = Some("Hack \\write18{calc}".to_string());
        doc.metadata.header_right = Some("Unbalanced $x".to_string());
        doc.metadata.footer_left = Some("Bad \\input{secret}".to_string());
        doc.metadata.footer_right = Some("Broken \\(y".to_string());
        let diags = validate_worksheet(&doc);
        assert!(has_errors(&diags));
        assert_eq!(diags.len(), 4);
    }
}
