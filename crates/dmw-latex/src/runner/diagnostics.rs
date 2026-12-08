use std::path::Path;
use std::sync::OnceLock;

use dmw_core::schema::{Diagnostic, DiagnosticSeverity};
use regex::Regex;

/// Parses TeX log output and maps `l.<line>` error markers back to the
/// enclosing `% @dmw:block_start id=<id>` tag in `tex_source`.
pub fn parse_tex_log_to_diagnostics(log: &str, tex_source: &str) -> Vec<Diagnostic> {
    static LINE_RE: OnceLock<Regex> = OnceLock::new();
    let line_re = LINE_RE.get_or_init(|| Regex::new(r"^l\.(\d+)\s*(.*)$").unwrap());

    let lines: Vec<&str> = log.lines().collect();
    let mut diags = Vec::new();
    let mut i = 0;

    while i < lines.len() {
        let trimmed = lines[i].trim();
        if let Some(msg) = trimmed.strip_prefix("! ") {
            let mut tex_line = None;
            for lookahead in lines.iter().skip(i + 1).take(6) {
                if let Some(caps) = line_re.captures(lookahead.trim()) {
                    tex_line = caps.get(1).and_then(|m| m.as_str().parse::<usize>().ok());
                    break;
                }
            }
            let block_id = tex_line.and_then(|ln| find_block_for_tex_line(tex_source, ln));
            let hint = block_id
                .as_ref()
                .map(|bid| format!("Check LaTeX math or TikZ syntax in block '{bid}'."));
            diags.push(Diagnostic {
                block_id,
                severity: DiagnosticSeverity::Error,
                message: msg.to_string(),
                tex_line,
                hint,
            });
        }
        i += 1;
    }

    diags
}

/// Maps a 1-based line number in generated `.tex` back to its enclosing block id.
pub fn find_block_for_tex_line(tex_source: &str, line_num: usize) -> Option<String> {
    let mut current_block: Option<String> = None;
    for (idx, line) in tex_source.lines().enumerate() {
        let one_based = idx + 1;
        if let Some(rest) = line.trim().strip_prefix("% @dmw:block_start id=") {
            let id = rest.split_whitespace().next().unwrap_or("");
            if !id.is_empty() {
                current_block = Some(id.to_string());
            }
        } else if line.trim().starts_with("% @dmw:block_end") && one_based < line_num {
            current_block = None;
        }
        if one_based >= line_num {
            return current_block;
        }
    }
    None
}

/// Reads page count and interactive AcroForm field names from a compiled PDF.
pub fn inspect_pdf_metadata(pdf_path: &Path) -> (Option<usize>, Vec<String>) {
    let Ok(doc) = lopdf::Document::load(pdf_path) else {
        return (None, Vec::new());
    };
    let page_count = Some(doc.get_pages().len());
    let mut field_names = Vec::new();
    for obj in doc.objects.values() {
        if let Ok(dict) = obj.as_dict() {
            if let Ok(subtype) = dict.get(b"Subtype").and_then(|v| v.as_name()) {
                if subtype == b"Widget" {
                    if let Ok(name_obj) = dict.get(b"T") {
                        if let Ok(bytes) = name_obj.as_str() {
                            field_names.push(String::from_utf8_lossy(bytes).to_string());
                        }
                    }
                }
            }
        }
    }
    (page_count, field_names)
}
