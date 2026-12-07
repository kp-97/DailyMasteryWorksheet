/// Escapes LaTeX special characters in prose segments while leaving inline and
/// display math segments (`$...$`, `$$...$$`, `\(...\)`, `\[...\]`, and
/// `\begin{align*}...\end{align*}`) untouched.
pub fn escape_latex_math_aware(input: &str) -> String {
    let mut out = String::with_capacity(input.len() + 16);
    let bytes = input.as_bytes();
    let len = bytes.len();
    let mut i = 0;

    while i < len {
        // Check for display math environments like \begin{align*}...\end{align*}
        if input[i..].starts_with("\\begin{") {
            if let Some(close_brace) = input[i + 7..].find('}') {
                let env = &input[i + 7..i + 7 + close_brace];
                if matches!(
                    env,
                    "align" | "align*" | "equation" | "equation*" | "gather" | "gather*" | "cases"
                ) {
                    let end_tag = format!("\\end{{{env}}}");
                    if let Some(end_pos) = input[i..].find(&end_tag) {
                        let stop = i + end_pos + end_tag.len();
                        out.push_str(&input[i..stop]);
                        i = stop;
                        continue;
                    }
                }
            }
        }

        // Check for \( ... \) or \[ ... \]
        if input[i..].starts_with("\\(") {
            if let Some(end_pos) = input[i + 2..].find("\\)") {
                let stop = i + 2 + end_pos + 2;
                out.push_str(&input[i..stop]);
                i = stop;
                continue;
            }
        }
        if input[i..].starts_with("\\[") {
            if let Some(end_pos) = input[i + 2..].find("\\]") {
                let stop = i + 2 + end_pos + 2;
                out.push_str(&input[i..stop]);
                i = stop;
                continue;
            }
        }

        // Preserve already-escaped dollar sign \$ in prose
        if input[i..].starts_with("\\$") {
            out.push_str("\\$");
            i += 2;
            continue;
        }

        // Display math $$...$$
        if input[i..].starts_with("$$") {
            if let Some(end_pos) = input[i + 2..].find("$$") {
                let stop = i + 2 + end_pos + 2;
                out.push_str(&input[i..stop]);
                i = stop;
                continue;
            }
        }

        // Inline math $...$
        if bytes[i] == b'$' {
            if let Some(end_rel) = find_closing_dollar(&input[i + 1..]) {
                let stop = i + 1 + end_rel + 1;
                out.push_str(&input[i..stop]);
                i = stop;
                continue;
            }
        }

        // Prose character
        let ch = input[i..].chars().next().unwrap();
        match ch {
            '%' => out.push_str("\\%"),
            '&' => out.push_str("\\&"),
            '_' => out.push_str("\\_"),
            '#' => out.push_str("\\#"),
            '~' => out.push_str("\\textasciitilde{}"),
            '^' => out.push_str("\\textasciicircum{}"),
            '{' => out.push_str("\\{"),
            '}' => out.push_str("\\}"),
            _ => out.push(ch),
        }
        i += ch.len_utf8();
    }

    out
}

fn find_closing_dollar(s: &str) -> Option<usize> {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            i += 2;
            continue;
        }
        if bytes[i] == b'$' {
            return Some(i);
        }
        i += 1;
    }
    None
}

/// Sanitizes an arbitrary block id into an ASCII-safe AcroForm field name.
pub fn sanitize_field_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    if cleaned.is_empty() {
        "field".to_string()
    } else {
        cleaned
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_prose_but_preserves_inline_and_display_math() {
        let input = "Find 50% of $x_1^2 + y_2$ for file_name & cost \\$100.";
        let escaped = escape_latex_math_aware(input);
        assert_eq!(
            escaped,
            "Find 50\\% of $x_1^2 + y_2$ for file\\_name \\& cost \\$100."
        );
    }

    #[test]
    fn preserves_align_and_bracket_math() {
        let input = "Given \\[ \\frac{a_1}{b_2} \\] and \\begin{align*} x_1 &= 2 \\\\ y_2 &= 3 \\end{align*} check #1.";
        let escaped = escape_latex_math_aware(input);
        assert!(escaped.contains("\\[ \\frac{a_1}{b_2} \\]"));
        assert!(escaped.contains("\\begin{align*} x_1 &= 2 \\\\ y_2 &= 3 \\end{align*}"));
        assert!(escaped.ends_with("check \\#1."));
    }
}
