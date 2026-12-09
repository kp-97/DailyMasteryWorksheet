use base64::Engine as _;
use dmw_core::storage::WorksheetRepository;
use dmw_latex::runner::discover_tex_engine;
use serde_json::{json, Value};
use tempfile::tempdir;

use super::McpServer;

fn send(server: &McpServer, payload: Value) -> Value {
    let line = serde_json::to_string(&payload).unwrap();
    let reply = server
        .handle_line(&line)
        .expect("expected JSON-RPC response");
    serde_json::from_str(&reply).unwrap()
}

#[test]
fn render_worksheet_preview_returns_missing_worksheet_error() {
    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("preview_missing.db")).unwrap();
    let server = McpServer::new(repo);

    let resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "render_worksheet_preview",
                "arguments": { "worksheet_id": "nonexistent-id" }
            }
        }),
    );

    assert!(resp.get("error").is_none());
    assert_eq!(resp["result"]["isError"], json!(true));
    let text = resp["result"]["content"][0]["text"].as_str().unwrap();
    let payload: Value = serde_json::from_str(text).unwrap();
    assert!(payload["error"].as_str().unwrap().contains("not found"));
}

#[test]
fn render_worksheet_preview_returns_multimodal_images_and_telemetry_when_tectonic_available() {
    if discover_tex_engine().is_none() {
        return;
    }

    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("preview_e2e.db")).unwrap();
    let server = McpServer::new(repo);

    let create_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "create_worksheet",
                "arguments": {
                    "metadata": {
                        "title": "Visual Inspection Smoke Test",
                        "subject": "Mathematics",
                        "tags": ["preview"]
                    },
                    "blocks": [
                        {
                            "type": "section",
                            "id": "sec_1",
                            "title": "Practice",
                            "page_break_before": false
                        },
                        {
                            "type": "question",
                            "id": "q_1",
                            "prompt": "Compute $\\int_0^1 x^2\\,dx$.",
                            "points": 3,
                            "fillable": true,
                            "page_break_before": false
                        }
                    ]
                }
            }
        }),
    );
    let created: Value = serde_json::from_str(
        create_resp["result"]["content"][0]["text"]
            .as_str()
            .unwrap(),
    )
    .unwrap();
    let ws_id = created["id"].as_str().unwrap();

    let preview_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "render_worksheet_preview",
                "arguments": {
                    "worksheet_id": ws_id,
                    "mode": "student",
                    "dpi": 120
                }
            }
        }),
    );

    assert!(preview_resp.get("error").is_none());
    assert_eq!(
        preview_resp["result"]["isError"],
        json!(false),
        "preview tool failed: {preview_resp}"
    );

    let content = preview_resp["result"]["content"].as_array().unwrap();
    assert!(
        content.len() >= 2,
        "Expected text summary + at least 1 image block, got {}",
        content.len()
    );
    assert_eq!(content[0]["type"], json!("text"));
    let summary: Value = serde_json::from_str(content[0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(summary["ok"], json!(true));
    assert_eq!(summary["dpi"], json!(120));
    assert!(summary["page_count"].as_u64().unwrap() >= 1);
    assert!(!summary["pages"].as_array().unwrap().is_empty());
    assert!(summary["block_pages"]
        .as_array()
        .unwrap()
        .iter()
        .any(|b| b["block_id"] == json!("q_1")));

    // Verify MCP image content block
    assert_eq!(content[1]["type"], json!("image"));
    assert_eq!(content[1]["mimeType"], json!("image/png"));
    let b64 = content[1]["data"].as_str().unwrap();
    let png_bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .expect("valid base64 png");
    assert!(png_bytes.starts_with(b"\x89PNG\r\n\x1a\n"));

    // Out-of-range page request returns a clean tool error
    let bad_page = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 3,
            "method": "tools/call",
            "params": {
                "name": "render_worksheet_preview",
                "arguments": {
                    "worksheet_id": ws_id,
                    "pages": [99]
                }
            }
        }),
    );
    assert_eq!(bad_page["result"]["isError"], json!(true));
}
