use std::path::PathBuf;

use dmw_core::schema::WorksheetDocument;
use dmw_core::storage::WorksheetRepository;
use serde_json::{json, Value};
use tempfile::tempdir;

use super::protocol::ERR_INVALID_PARAMS;
use super::McpServer;

fn send(server: &McpServer, payload: Value) -> Value {
    let line = serde_json::to_string(&payload).unwrap();
    let reply = server
        .handle_line(&line)
        .expect("expected JSON-RPC response");
    serde_json::from_str(&reply).unwrap()
}

fn parse_tool_text(resp: &Value) -> Value {
    assert!(resp.get("error").is_none(), "unexpected error: {resp}");
    let result = resp.get("result").expect("missing result");
    assert_eq!(
        result["isError"],
        json!(false),
        "tool returned error: {result}"
    );
    let text = result["content"][0]["text"]
        .as_str()
        .expect("missing content[0].text");
    serde_json::from_str(text).expect("tool text should be valid JSON")
}

#[test]
fn mcp_end_to_end_workflow() {
    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("mcp_test.db")).unwrap();
    let server = McpServer::new(repo);

    // 1. initialize
    let init_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2024-11-05",
                "clientInfo": { "name": "test-client", "version": "0.1.0" },
                "capabilities": {}
            }
        }),
    );
    assert_eq!(init_resp["result"]["protocolVersion"], json!("2024-11-05"));
    assert_eq!(init_resp["result"]["serverInfo"]["name"], json!("dmw-mcp"));
    assert!(init_resp["result"]["capabilities"]["tools"].is_object());
    assert!(init_resp["result"]["capabilities"]["resources"].is_object());
    assert!(init_resp["result"]["capabilities"]["prompts"].is_object());

    // notifications/initialized returns no response
    let notif_line = serde_json::to_string(&json!({
        "jsonrpc": "2.0",
        "method": "notifications/initialized"
    }))
    .unwrap();
    assert!(server.handle_line(&notif_line).is_none());

    // ping
    let ping_resp = send(
        &server,
        json!({ "jsonrpc": "2.0", "id": 2, "method": "ping" }),
    );
    assert_eq!(ping_resp["result"], json!({}));

    // 2. tools/list
    let list_resp = send(
        &server,
        json!({ "jsonrpc": "2.0", "id": 3, "method": "tools/list" }),
    );
    let tools = list_resp["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 13);
    let tool_names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
    assert!(tool_names.contains(&"create_worksheet"));
    assert!(tool_names.contains(&"add_blocks_batch"));
    assert!(tool_names.contains(&"validate_worksheet"));
    assert!(tool_names.contains(&"render_worksheet_preview"));
    assert!(tool_names.contains(&"export_worksheet"));

    // 3. create_worksheet
    let create_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 4,
            "method": "tools/call",
            "params": {
                "name": "create_worksheet",
                "arguments": {
                    "metadata": {
                        "title": "Linear Algebra Drill",
                        "subject": "Mathematics",
                        "tags": ["matrices", "eigenvalues"]
                    }
                }
            }
        }),
    );
    let created = parse_tool_text(&create_resp);
    let ws_id = created["id"].as_str().unwrap().to_string();
    assert_eq!(created["revision"], json!(1));
    assert_eq!(created["blocks"].as_array().unwrap().len(), 0);

    // 4. add_blocks_batch
    let batch_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 5,
            "method": "tools/call",
            "params": {
                "name": "add_blocks_batch",
                "arguments": {
                    "worksheet_id": ws_id,
                    "expected_revision": 1,
                    "blocks": [
                        {
                            "type": "section",
                            "id": "sec_1",
                            "title": "Determinants"
                        },
                        {
                            "type": "question",
                            "id": "q_1",
                            "prompt": "Compute $\\det(A)$ for $A = \\begin{pmatrix} 2 & 1 \\\\ 1 & 3 \\end{pmatrix}$.",
                            "points": 5
                        },
                        {
                            "type": "answer",
                            "id": "a_1",
                            "question_id": "q_1",
                            "final_answer": "$5$",
                            "steps": ["$2(3) - 1(1) = 5$"]
                        }
                    ]
                }
            }
        }),
    );
    let after_batch = parse_tool_text(&batch_resp);
    assert_eq!(after_batch["revision"], json!(2));
    assert_eq!(after_batch["blocks"].as_array().unwrap().len(), 3);

    // 5. validate_worksheet
    let val_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 6,
            "method": "tools/call",
            "params": {
                "name": "validate_worksheet",
                "arguments": { "worksheet_id": ws_id }
            }
        }),
    );
    let val = parse_tool_text(&val_resp);
    assert_eq!(val["valid"], json!(true));
    assert_eq!(val["diagnostics"].as_array().unwrap().len(), 0);

    // 6. update_block
    let upd_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 7,
            "method": "tools/call",
            "params": {
                "name": "update_block",
                "arguments": {
                    "worksheet_id": ws_id,
                    "expected_revision": 2,
                    "block_id": "q_1",
                    "block": {
                        "type": "question",
                        "id": "q_1",
                        "prompt": "Find the determinant and trace of $A = \\begin{pmatrix} 2 & 1 \\\\ 1 & 3 \\end{pmatrix}$.",
                        "points": 6
                    }
                }
            }
        }),
    );
    let after_upd = parse_tool_text(&upd_resp);
    assert_eq!(after_upd["revision"], json!(3));
    assert_eq!(after_upd["blocks"][1]["points"], json!(6));

    // 7. resources/list & resources/read
    let res_list = send(
        &server,
        json!({ "jsonrpc": "2.0", "id": 8, "method": "resources/list" }),
    );
    let resources = res_list["result"]["resources"].as_array().unwrap();
    assert_eq!(resources.len(), 3); // worksheet://list + json + tex

    let read_list = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 9,
            "method": "resources/read",
            "params": { "uri": "worksheet://list" }
        }),
    );
    let list_text = read_list["result"]["contents"][0]["text"].as_str().unwrap();
    assert!(list_text.contains("Linear Algebra Drill"));

    let read_json = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 10,
            "method": "resources/read",
            "params": { "uri": format!("worksheet://{ws_id}/json") }
        }),
    );
    let json_text = read_json["result"]["contents"][0]["text"].as_str().unwrap();
    let parsed_doc: WorksheetDocument = serde_json::from_str(json_text).unwrap();
    assert_eq!(parsed_doc.revision, 3);
    assert_eq!(parsed_doc.blocks.len(), 3);

    let read_tex = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 11,
            "method": "resources/read",
            "params": { "uri": format!("worksheet://{ws_id}/tex?mode=answer_key_inline") }
        }),
    );
    let tex_text = read_tex["result"]["contents"][0]["text"].as_str().unwrap();
    assert!(tex_text.contains("\\documentclass"));
    assert!(tex_text.contains("Linear Algebra Drill"));
    assert!(tex_text.contains("Find the determinant and trace"));

    // 8. export_worksheet (tex format works without a LaTeX engine)
    let export_dir = dir.path().join("exports");
    let export_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 12,
            "method": "tools/call",
            "params": {
                "name": "export_worksheet",
                "arguments": {
                    "worksheet_id": ws_id,
                    "mode": "student",
                    "format": "tex",
                    "output_dir": export_dir.to_string_lossy()
                }
            }
        }),
    );
    let exported = parse_tool_text(&export_resp);
    assert_eq!(exported["ok"], json!(true));
    let tex_path = PathBuf::from(exported["tex_path"].as_str().unwrap());
    assert!(tex_path.is_file());
}

#[test]
fn mcp_prompts_list_and_get() {
    let dir = tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("prompts_test.db")).unwrap();
    let server = McpServer::new(repo);

    // prompts/list returns all 3 curated STEM templates
    let list_resp = send(
        &server,
        json!({ "jsonrpc": "2.0", "id": 1, "method": "prompts/list" }),
    );
    assert!(list_resp.get("error").is_none());
    let prompts = list_resp["result"]["prompts"].as_array().unwrap();
    assert_eq!(prompts.len(), 3);
    let names: Vec<&str> = prompts
        .iter()
        .map(|p| p["name"].as_str().unwrap())
        .collect();
    assert_eq!(
        names,
        vec![
            "daily_mastery_drill",
            "worked_example_sheet",
            "exam_review_set"
        ]
    );

    // prompts/get: daily_mastery_drill with all args
    let drill_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 2,
            "method": "prompts/get",
            "params": {
                "name": "daily_mastery_drill",
                "arguments": {
                    "topic": "Integration by Parts",
                    "subject": "Calculus",
                    "question_count": "8",
                    "difficulty": "challenging"
                }
            }
        }),
    );
    assert!(drill_resp.get("error").is_none());
    let drill_text = drill_resp["result"]["messages"][0]["content"]["text"]
        .as_str()
        .unwrap();
    assert!(drill_text.contains("Integration by Parts"));
    assert!(drill_text.contains("Calculus"));
    assert!(drill_text.contains("8"));
    assert!(drill_text.contains("challenging"));

    // prompts/get: worked_example_sheet with required arg only
    let worked_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 3,
            "method": "prompts/get",
            "params": {
                "name": "worked_example_sheet",
                "arguments": {
                    "topic": "Stoichiometry"
                }
            }
        }),
    );
    assert!(worked_resp.get("error").is_none());
    let worked_text = worked_resp["result"]["messages"][0]["content"]["text"]
        .as_str()
        .unwrap();
    assert!(worked_text.contains("Stoichiometry"));
    assert!(worked_text.contains("STEM"));

    // prompts/get: exam_review_set with custom duration
    let exam_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 4,
            "method": "prompts/get",
            "params": {
                "name": "exam_review_set",
                "arguments": {
                    "topic": "Electromagnetism",
                    "subject": "Physics",
                    "duration": "60 minutes"
                }
            }
        }),
    );
    assert!(exam_resp.get("error").is_none());
    let exam_text = exam_resp["result"]["messages"][0]["content"]["text"]
        .as_str()
        .unwrap();
    assert!(exam_text.contains("Electromagnetism"));
    assert!(exam_text.contains("Physics"));
    assert!(exam_text.contains("60 minutes"));

    // prompts/get: missing required `topic` returns ERR_INVALID_PARAMS
    let missing_topic = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 5,
            "method": "prompts/get",
            "params": {
                "name": "daily_mastery_drill",
                "arguments": { "subject": "Physics" }
            }
        }),
    );
    assert_eq!(missing_topic["error"]["code"], json!(ERR_INVALID_PARAMS));

    // prompts/get: unknown prompt returns ERR_INVALID_PARAMS
    let unknown_prompt = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 6,
            "method": "prompts/get",
            "params": {
                "name": "nonexistent_prompt",
                "arguments": { "topic": "Algebra" }
            }
        }),
    );
    assert_eq!(unknown_prompt["error"]["code"], json!(ERR_INVALID_PARAMS));
}

#[test]
fn mcp_kill_switch_blocks_tools_and_resources_when_disabled() {
    let dir = tempfile::tempdir().unwrap();
    let repo = WorksheetRepository::open(dir.path().join("worksheets.db")).unwrap();
    let server = McpServer::new(repo);
    let settings_file = dir.path().join("settings.json");

    // Disable MCP in settings.json
    dmw_core::settings::save_settings_to(
        &settings_file,
        &dmw_core::settings::AppSettings {
            mcp_enabled: false,
            ..Default::default()
        },
    )
    .unwrap();

    let blocked_tool = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 10,
            "method": "tools/call",
            "params": { "name": "list_worksheets", "arguments": {} }
        }),
    );
    assert_eq!(blocked_tool["result"]["isError"], json!(true));
    assert!(blocked_tool["result"]["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("turned Off"));

    let blocked_res = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 11,
            "method": "resources/read",
            "params": { "uri": "worksheet://list" }
        }),
    );
    assert!(blocked_res["error"]["message"]
        .as_str()
        .unwrap()
        .contains("turned Off"));

    // Re-enable MCP
    dmw_core::settings::save_settings_to(
        &settings_file,
        &dmw_core::settings::AppSettings {
            mcp_enabled: true,
            ..Default::default()
        },
    )
    .unwrap();

    let allowed_tool = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 12,
            "method": "tools/call",
            "params": { "name": "list_worksheets", "arguments": {} }
        }),
    );
    assert_ne!(allowed_tool["result"]["isError"], json!(true));
}
