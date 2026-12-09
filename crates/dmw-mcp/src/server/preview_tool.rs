use std::path::Path;

use base64::Engine as _;
use dmw_latex::preview::render_pdf_preview;
use dmw_latex::runner::compile_worksheet;
use dmw_latex::telemetry::load_layout_telemetry_for_compile;
use dmw_latex::workspace_files::sync_compiled_outputs;
use serde_json::{json, Value};

use super::args::{parse_args, storage_error_json, RenderWorksheetPreviewArgs};
use super::McpServer;

fn text_content(payload: &Value) -> Value {
    let text = serde_json::to_string_pretty(payload).unwrap_or_else(|_| payload.to_string());
    json!({ "type": "text", "text": text })
}

impl McpServer {
    pub(super) fn tool_render_worksheet_preview(
        &self,
        raw_args: Value,
    ) -> Result<(Vec<Value>, bool), (i64, String)> {
        let args: RenderWorksheetPreviewArgs = parse_args(raw_args)?;
        let doc = match self.repo.get(&args.worksheet_id) {
            Ok(d) => d,
            Err(err) => return Ok((vec![text_content(&storage_error_json(&err))], true)),
        };

        let compile = compile_worksheet(&doc, args.mode, args.interactive_forms);
        sync_compiled_outputs(&self.repo, &doc, args.mode, &compile);
        if !compile.ok {
            let payload = json!({
                "ok": false,
                "worksheet_id": doc.id,
                "mode": args.mode,
                "diagnostics": compile.diagnostics,
            });
            return Ok((vec![text_content(&payload)], true));
        }

        let Some(pdf_path_str) = compile.pdf_path.as_deref() else {
            let payload = json!({
                "ok": false,
                "worksheet_id": doc.id,
                "mode": args.mode,
                "error": "Compilation succeeded without producing a PDF path.",
            });
            return Ok((vec![text_content(&payload)], true));
        };

        let rendered =
            match render_pdf_preview(Path::new(pdf_path_str), args.pages.as_deref(), args.dpi) {
                Ok(r) => r,
                Err(err) => {
                    let payload = json!({
                        "ok": false,
                        "worksheet_id": doc.id,
                        "mode": args.mode,
                        "error": err,
                    });
                    return Ok((vec![text_content(&payload)], true));
                }
            };

        let telemetry = load_layout_telemetry_for_compile(&compile);
        let rendered_pages: Vec<usize> = rendered.pages.iter().map(|p| p.metrics.page).collect();
        let page_metrics: Vec<_> = rendered.pages.iter().map(|p| &p.metrics).collect();

        let summary = json!({
            "ok": true,
            "worksheet_id": doc.id,
            "revision": doc.revision,
            "mode": args.mode,
            "dpi": rendered.dpi,
            "page_count": rendered.total_pages,
            "rendered_pages": rendered_pages,
            "pages": page_metrics,
            "overflow_warnings": telemetry.overflow_warnings,
            "block_pages": telemetry.block_pages,
            "diagnostics": compile.diagnostics,
        });

        let mut content = Vec::with_capacity(1 + rendered.pages.len());
        content.push(text_content(&summary));

        for page in rendered.pages {
            let encoded = base64::engine::general_purpose::STANDARD.encode(&page.png_bytes);
            content.push(json!({
                "type": "image",
                "data": encoded,
                "mimeType": "image/png",
            }));
        }

        Ok((content, false))
    }
}
