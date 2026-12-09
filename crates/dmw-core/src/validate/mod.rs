mod latex_safety;

use std::collections::HashSet;

use crate::schema::{Block, Diagnostic, DiagnosticSeverity, DiagramKind, WorksheetDocument};

use latex_safety::{check_forbidden_primitives, check_text_safety};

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
                    DiagramKind::Svg => {
                        if !crate::assets::is_inline_svg(&dg.source)
                            && (dg.source.contains("..")
                                || dg.source.starts_with('/')
                                || dg.source.starts_with('\\')
                                || dg.source.contains(":\\"))
                        {
                            diagnostics.push(Diagnostic {
                                block_id: bid.clone(),
                                severity: DiagnosticSeverity::Error,
                                message: "Diagram asset path must be relative and cannot contain '..'.".to_string(),
                                tex_line: None,
                                hint: Some("Store assets inside the worksheet asset folder and reference by filename, or provide inline <svg> markup.".to_string()),
                            });
                        }
                    }
                    DiagramKind::Image => {
                        if dg.source.contains("..")
                            || dg.source.starts_with('/')
                            || dg.source.starts_with('\\')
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

        // Validate any embedded diagrams attached to this block
        for (idx, ed) in block.embedded_diagrams().iter().enumerate() {
            let field_prefix = format!("diagrams[{idx}]");
            if ed.source.trim().is_empty() {
                diagnostics.push(Diagnostic {
                    block_id: bid.clone(),
                    severity: DiagnosticSeverity::Error,
                    message: format!("Embedded diagram #{idx} source cannot be empty."),
                    tex_line: None,
                    hint: None,
                });
            }
            if !(0.2..=1.0).contains(&ed.width_fraction) {
                diagnostics.push(Diagnostic {
                    block_id: bid.clone(),
                    severity: DiagnosticSeverity::Error,
                    message: format!(
                        "Embedded diagram #{idx} width_fraction ({}) must be between 0.2 and 1.0.",
                        ed.width_fraction
                    ),
                    tex_line: None,
                    hint: None,
                });
            }
            match ed.kind {
                DiagramKind::Tikz => {
                    check_forbidden_primitives(
                        bid.as_deref(),
                        &format!("{field_prefix}.source"),
                        &ed.source,
                        &mut diagnostics,
                    );
                }
                DiagramKind::Svg => {
                    if !crate::assets::is_inline_svg(&ed.source)
                        && (ed.source.contains("..")
                            || ed.source.starts_with('/')
                            || ed.source.starts_with('\\')
                            || ed.source.contains(":\\"))
                    {
                        diagnostics.push(Diagnostic {
                            block_id: bid.clone(),
                            severity: DiagnosticSeverity::Error,
                            message: "Embedded diagram asset path must be relative and cannot contain '..'.".to_string(),
                            tex_line: None,
                            hint: Some("Store assets inside the worksheet asset folder or provide inline <svg> markup.".to_string()),
                        });
                    }
                }
                DiagramKind::Image => {
                    if ed.source.contains("..")
                        || ed.source.starts_with('/')
                        || ed.source.starts_with('\\')
                        || ed.source.contains(":\\")
                    {
                        diagnostics.push(Diagnostic {
                            block_id: bid.clone(),
                            severity: DiagnosticSeverity::Error,
                            message: "Embedded diagram asset path must be relative and cannot contain '..'.".to_string(),
                            tex_line: None,
                            hint: Some("Store assets inside the worksheet asset folder and reference by filename.".to_string()),
                        });
                    }
                }
            }
            if let Some(cap) = &ed.caption {
                check_text_safety(
                    bid.as_deref(),
                    &format!("{field_prefix}.caption"),
                    cap,
                    &mut diagnostics,
                );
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
