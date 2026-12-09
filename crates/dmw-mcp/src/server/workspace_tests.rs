use dmw_core::schema::{WorksheetDocument, WorksheetMetadata};
use dmw_core::storage::WorksheetRepository;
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
fn mcp_drafts_into_mounted_workspace_folders_and_sees_external_files() {
    let dir = tempdir().unwrap();
    let mounted = dir.path().join("mounted_courses");
    let repo = WorksheetRepository::open(dir.path().join("mcp_ws.db")).unwrap();
    repo.mount_workspace(Some(&mounted), false).unwrap();

    let server = McpServer::new(repo.clone());

    // 1. Agent creates a worksheet directly inside `Calculus/Limits`
    let create_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {
                "name": "create_worksheet",
                "arguments": {
                    "folder_path": "Calculus/Limits",
                    "metadata": {
                        "title": "Squeeze Theorem",
                        "subject": "Calculus",
                        "tags": ["limits"]
                    },
                    "blocks": []
                }
            }
        }),
    );
    assert_eq!(create_resp["result"]["isError"], json!(false));

    let folder_dir = mounted.join("Calculus").join("Limits");
    assert!(folder_dir.join("squeeze-theorem.dmw.json").is_file());
    assert!(folder_dir.join("squeeze-theorem.tex").is_file());

    // 2. External file dropped into `mounted/Algebra/` is immediately visible to `list_worksheets`
    let alg_dir = mounted.join("Algebra");
    std::fs::create_dir_all(&alg_dir).unwrap();
    let ext_doc = WorksheetDocument::new(
        WorksheetMetadata {
            title: "Factoring Quadratics".to_string(),
            subtitle: None,
            subject: "Algebra".to_string(),
            tags: vec!["quadratics".to_string()],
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
        vec![],
    );
    std::fs::write(
        alg_dir.join("factoring-quadratics.dmw.json"),
        serde_json::to_string_pretty(&ext_doc).unwrap(),
    )
    .unwrap();

    let list_resp = send(
        &server,
        json!({
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {
                "name": "list_worksheets",
                "arguments": {}
            }
        }),
    );
    let text = list_resp["result"]["content"][0]["text"].as_str().unwrap();
    let parsed: Value = serde_json::from_str(text).unwrap();
    assert_eq!(parsed["count"], json!(2));
}
