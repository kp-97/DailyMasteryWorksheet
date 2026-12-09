use dmw_core::schema::AnswerBlock;

use crate::escape::escape_latex_math_aware;

pub(super) fn render_answer_block(
    a: &AnswerBlock,
    qnum: Option<usize>,
    parts_on_new_line: bool,
) -> String {
    let heading = match qnum {
        Some(n) => format!("Solution {n}"),
        None => "Solution".to_string(),
    };
    let mut out = format!("\n% @dmw:block_start id={} type=answer\n", a.id);
    if a.page_break_before {
        out.push_str("\\clearpage\n");
    }
    out.push_str(&format!("\\dmwblockmarker{{START}}{{{}}}\n", a.id));
    out.push_str(&format!("\\begin{{dmwanswerbox}}{{{heading}}}\n"));
    let mut ans_body = format_final_answer_latex(&a.final_answer, parts_on_new_line);
    if !a.steps.is_empty() {
        ans_body.push_str("\\begin{enumerate}[leftmargin=1.6em,itemsep=2pt,topsep=4pt]\n");
        for step in &a.steps {
            ans_body.push_str(&format!("  \\item {}\n", escape_latex_math_aware(step)));
        }
        ans_body.push_str("\\end{enumerate}\n");
    }
    if let Some(notes) = &a.notes {
        if !notes.trim().is_empty() {
            ans_body.push_str(&format!(
                "\\vspace{{2pt}}{{\\small\\color{{dmwMuted}}\\textit{{Note: {}}}}}\n",
                escape_latex_math_aware(notes)
            ));
        }
    }
    out.push_str(&super::diagrams::wrap_with_embedded_diagrams(
        &ans_body,
        &a.diagrams,
    ));
    out.push_str("\\end{dmwanswerbox}\n");
    out.push_str(&format!("\\dmwblockmarker{{END}}{{{}}}\n", a.id));
    out.push_str(&format!("% @dmw:block_end id={}\n", a.id));
    out
}

fn format_final_answer_latex(raw: &str, parts_on_new_line: bool) -> String {
    if parts_on_new_line {
        let parts = split_answer_parts(raw);
        if parts.len() > 1 {
            let escaped: Vec<String> = parts.iter().map(|p| escape_latex_math_aware(p)).collect();
            return format!(
                "\\textbf{{Final Answer:}}\\\\\n{}\n",
                escaped.join("\\\\\n")
            );
        }
    }
    format!(
        "\\textbf{{Final Answer:}} {}\n",
        escape_latex_math_aware(raw)
    )
}

/// Splits a multi-part final answer string into individual parts when part
/// labels such as `(a)`, `(b)`, `(c)` or `(i)`, `(ii)` appear outside math
/// mode, or when explicit newlines separate parts.
fn split_answer_parts(raw: &str) -> Vec<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }

    let mut split_indices: Vec<usize> = Vec::new();
    let bytes = trimmed.as_bytes();
    let mut i = 0;
    let mut in_math = false;
    let mut in_display_math = false;

    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            i += 2;
            continue;
        }
        if bytes[i] == b'$' {
            if !in_math && i + 1 < bytes.len() && bytes[i + 1] == b'$' {
                in_display_math = !in_display_math;
                i += 2;
                continue;
            } else if !in_display_math {
                in_math = !in_math;
                i += 1;
                continue;
            }
        }
        if !in_math && !in_display_math && bytes[i] == b'(' {
            let at_boundary =
                i == 0 || matches!(bytes[i - 1], b' ' | b'\t' | b'\n' | b'\r' | b';' | b',');
            if at_boundary && is_part_label_at(bytes, i) {
                split_indices.push(i);
            }
        }
        i += 1;
    }

    if split_indices.len() >= 2 {
        let mut parts = Vec::new();
        if split_indices[0] > 0 {
            let prefix = trimmed[..split_indices[0]]
                .trim()
                .trim_end_matches([';', ','])
                .trim();
            if !prefix.is_empty() {
                parts.push(prefix.to_string());
            }
        }
        for window_idx in 0..split_indices.len() {
            let start = split_indices[window_idx];
            let end = if window_idx + 1 < split_indices.len() {
                split_indices[window_idx + 1]
            } else {
                trimmed.len()
            };
            let segment = trimmed[start..end]
                .trim()
                .trim_end_matches([';', ','])
                .trim();
            if !segment.is_empty() {
                parts.push(segment.to_string());
            }
        }
        return parts;
    }

    let lines: Vec<String> = trimmed
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(ToString::to_string)
        .collect();
    if lines.len() >= 2 {
        return lines;
    }

    vec![trimmed.to_string()]
}

/// Checks if `bytes[start..]` starts with a part label like `(a) `, `(b) `,
/// or roman numerals `(i) `, `(ii) `, `(iii) `, `(iv) `, `(v) `, `(vi) `.
fn is_part_label_at(bytes: &[u8], start: usize) -> bool {
    if bytes.get(start) != Some(&b'(') {
        return false;
    }
    let mut end = start + 1;
    while end < bytes.len() && end - start <= 5 && bytes[end].is_ascii_lowercase() {
        end += 1;
    }
    let len = end - (start + 1);
    if len == 0 || bytes.get(end) != Some(&b')') {
        return false;
    }
    let label = &bytes[start + 1..end];
    let valid_label = len == 1
        || matches!(
            label,
            b"ii" | b"iii" | b"iv" | b"vi" | b"vii" | b"viii" | b"ix"
        );
    if !valid_label {
        return false;
    }
    matches!(bytes.get(end + 1), Some(b' ' | b'\t' | b'\n' | b'\r'))
}
