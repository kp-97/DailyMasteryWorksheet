use std::sync::OnceLock;

use regex::Regex;

use crate::schema::{Diagnostic, DiagnosticSeverity};

fn forbidden_latex_regex() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(
            r"\\(write18|immediate|openin|openout|read|write|input|include|catcode|directlua|shellescape)\b",
        )
        .expect("valid forbidden latex regex")
    })
}

pub(super) fn check_text_safety(
    block_id: Option<&str>,
    field: &str,
    text: &str,
    diagnostics: &mut Vec<Diagnostic>,
) {
    check_forbidden_primitives(block_id, field, text, diagnostics);
    check_balanced_math(block_id, field, text, diagnostics);
}

pub(super) fn check_forbidden_primitives(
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
