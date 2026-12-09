use std::collections::HashMap;
use std::path::Path;
use std::sync::OnceLock;

use regex::Regex;
use serde::{Deserialize, Serialize};

use crate::runner::{find_block_for_tex_line, CompileResult};

const UNDERFULL_VBOX_BADNESS_THRESHOLD: u32 = 5000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LayoutOverflowWarning {
    pub kind: String,
    pub message: String,
    pub amount_pt: Option<f32>,
    pub tex_line: Option<usize>,
    pub block_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct BlockPageSpan {
    pub block_id: String,
    pub start_page: usize,
    pub end_page: usize,
    pub split_across_pages: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct LayoutTelemetry {
    pub overflow_warnings: Vec<LayoutOverflowWarning>,
    pub block_pages: Vec<BlockPageSpan>,
}

/// Loads `compile.log` adjacent to a compiled PDF and extracts layout telemetry.
pub fn load_layout_telemetry_for_compile(compile: &CompileResult) -> LayoutTelemetry {
    let Some(pdf_path) = compile.pdf_path.as_deref() else {
        return LayoutTelemetry::default();
    };
    let log_path = Path::new(pdf_path).with_file_name("compile.log");
    let Ok(log) = std::fs::read_to_string(log_path) else {
        return LayoutTelemetry::default();
    };
    parse_layout_telemetry(&log, &compile.tex_source)
}

/// Extracts layout warnings (`Overfull \hbox`, `Overfull \vbox`, severe `Underfull \vbox`)
/// and per-block page spans (`DMW_BLOCK_START` / `DMW_BLOCK_END` markers) from a TeX compile log.
pub fn parse_layout_telemetry(log: &str, tex_source: &str) -> LayoutTelemetry {
    LayoutTelemetry {
        overflow_warnings: parse_overflow_warnings(log, tex_source),
        block_pages: parse_block_page_spans(log),
    }
}

fn parse_overflow_warnings(log: &str, tex_source: &str) -> Vec<LayoutOverflowWarning> {
    static OVERFULL_HBOX_RE: OnceLock<Regex> = OnceLock::new();
    static OVERFULL_VBOX_RE: OnceLock<Regex> = OnceLock::new();
    static UNDERFULL_VBOX_RE: OnceLock<Regex> = OnceLock::new();
    static LINE_HINT_RE: OnceLock<Regex> = OnceLock::new();

    let hbox_re = OVERFULL_HBOX_RE
        .get_or_init(|| Regex::new(r"Overfull \\hbox \((\d+(?:\.\d+)?)pt too wide\)").unwrap());
    let vbox_re = OVERFULL_VBOX_RE
        .get_or_init(|| Regex::new(r"Overfull \\vbox \((\d+(?:\.\d+)?)pt too high\)").unwrap());
    let underfull_re = UNDERFULL_VBOX_RE
        .get_or_init(|| Regex::new(r"Underfull \\vbox \(badness (\d+)\)").unwrap());
    let line_re =
        LINE_HINT_RE.get_or_init(|| Regex::new(r"(?:at lines?|detected at line) (\d+)").unwrap());

    let mut warnings = Vec::new();
    for raw_line in log.lines() {
        let line = raw_line.trim();
        if let Some(caps) = hbox_re.captures(line) {
            let amount_pt = caps.get(1).and_then(|m| m.as_str().parse::<f32>().ok());
            let tex_line = line_re
                .captures(line)
                .and_then(|c| c.get(1))
                .and_then(|m| m.as_str().parse::<usize>().ok());
            let block_id = tex_line.and_then(|ln| find_block_for_tex_line(tex_source, ln));
            warnings.push(LayoutOverflowWarning {
                kind: "overfull_hbox".to_string(),
                message: line.to_string(),
                amount_pt,
                tex_line,
                block_id,
            });
        } else if let Some(caps) = vbox_re.captures(line) {
            let amount_pt = caps.get(1).and_then(|m| m.as_str().parse::<f32>().ok());
            let tex_line = line_re
                .captures(line)
                .and_then(|c| c.get(1))
                .and_then(|m| m.as_str().parse::<usize>().ok());
            let block_id = tex_line.and_then(|ln| find_block_for_tex_line(tex_source, ln));
            warnings.push(LayoutOverflowWarning {
                kind: "overfull_vbox".to_string(),
                message: line.to_string(),
                amount_pt,
                tex_line,
                block_id,
            });
        } else if let Some(caps) = underfull_re.captures(line) {
            let badness = caps
                .get(1)
                .and_then(|m| m.as_str().parse::<u32>().ok())
                .unwrap_or(0);
            if badness >= UNDERFULL_VBOX_BADNESS_THRESHOLD {
                let tex_line = line_re
                    .captures(line)
                    .and_then(|c| c.get(1))
                    .and_then(|m| m.as_str().parse::<usize>().ok());
                let block_id = tex_line.and_then(|ln| find_block_for_tex_line(tex_source, ln));
                warnings.push(LayoutOverflowWarning {
                    kind: "underfull_vbox".to_string(),
                    message: line.to_string(),
                    amount_pt: None,
                    tex_line,
                    block_id,
                });
            }
        }
    }

    warnings
}

fn parse_block_page_spans(log: &str) -> Vec<BlockPageSpan> {
    static MARKER_RE: OnceLock<Regex> = OnceLock::new();
    let marker_re = MARKER_RE
        .get_or_init(|| Regex::new(r"DMW_BLOCK_(START|END):([A-Za-z0-9_\-]+):(\d+)").unwrap());

    // Tectonic runs multiple passes; whenever a previously seen block start appears again,
    // reset to keep only the final pass's page assignments.
    let mut order: Vec<String> = Vec::new();
    let mut starts: HashMap<String, usize> = HashMap::new();
    let mut ends: HashMap<String, usize> = HashMap::new();

    for caps in marker_re.captures_iter(log) {
        let kind = &caps[1];
        let block_id = caps[2].to_string();
        let Ok(page) = caps[3].parse::<usize>() else {
            continue;
        };

        if kind == "START" {
            if starts.contains_key(&block_id) {
                order.clear();
                starts.clear();
                ends.clear();
            }
            order.push(block_id.clone());
            starts.insert(block_id, page);
        } else {
            ends.insert(block_id, page);
        }
    }

    order
        .into_iter()
        .filter_map(|block_id| {
            let start_page = *starts.get(&block_id)?;
            let end_page = ends
                .get(&block_id)
                .copied()
                .unwrap_or(start_page)
                .max(start_page);
            Some(BlockPageSpan {
                block_id,
                start_page,
                end_page,
                split_across_pages: end_page > start_page,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_overflow_warnings_and_maps_blocks() {
        let tex =
            "% @dmw:block_start id=q_1 type=question\nline 2\nline 3\n% @dmw:block_end id=q_1\n";
        let log = "\
Overfull \\hbox (14.25pt too wide) in paragraph at lines 2--3
Overfull \\vbox (6.5pt too high) detected at line 3
Underfull \\vbox (badness 1200) has occurred while \\output is active
Underfull \\vbox (badness 10000) has occurred while \\output is active at line 3
";

        let telemetry = parse_layout_telemetry(log, tex);
        assert_eq!(telemetry.overflow_warnings.len(), 3);
        assert_eq!(telemetry.overflow_warnings[0].kind, "overfull_hbox");
        assert_eq!(telemetry.overflow_warnings[0].amount_pt, Some(14.25));
        assert_eq!(
            telemetry.overflow_warnings[0].block_id.as_deref(),
            Some("q_1")
        );
        assert_eq!(telemetry.overflow_warnings[1].kind, "overfull_vbox");
        assert_eq!(telemetry.overflow_warnings[2].kind, "underfull_vbox");
    }

    #[test]
    fn parses_block_page_spans_using_final_tex_pass() {
        let log = "\
DMW_BLOCK_START:sec_1:1
DMW_BLOCK_END:sec_1:1
DMW_BLOCK_START:q_1:1
DMW_BLOCK_END:q_1:2
DMW_BLOCK_START:sec_1:1
DMW_BLOCK_END:sec_1:1
DMW_BLOCK_START:q_1:2
DMW_BLOCK_END:q_1:2
DMW_BLOCK_START:q_2:2
DMW_BLOCK_END:q_2:3
";

        let telemetry = parse_layout_telemetry(log, "");
        assert_eq!(
            telemetry.block_pages,
            vec![
                BlockPageSpan {
                    block_id: "sec_1".to_string(),
                    start_page: 1,
                    end_page: 1,
                    split_across_pages: false,
                },
                BlockPageSpan {
                    block_id: "q_1".to_string(),
                    start_page: 2,
                    end_page: 2,
                    split_across_pages: false,
                },
                BlockPageSpan {
                    block_id: "q_2".to_string(),
                    start_page: 2,
                    end_page: 3,
                    split_across_pages: true,
                },
            ]
        );
    }
}
