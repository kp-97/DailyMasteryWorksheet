use dmw_core::schema::ExportMode;
use dmw_core::storage::StorageError;
use dmw_latex::template::render_worksheet_latex;
use serde_json::{json, Value};

use super::args::ResourceReadParams;
use super::protocol::{JsonRpcResponse, ERR_INTERNAL, ERR_INVALID_PARAMS, ERR_RESOURCE_NOT_FOUND};
use super::McpServer;

impl McpServer {
    pub(super) fn handle_resources_list(&self, id: Value) -> JsonRpcResponse {
        let mut resources = vec![json!({
            "uri": "worksheet://list",
            "name": "All Worksheets",
            "description": "JSON summary list of all stored worksheets",
            "mimeType": "application/json"
        })];

        match self.repo.list(None, None, None, None) {
            Ok(list) => {
                for item in list {
                    resources.push(json!({
                        "uri": format!("worksheet://{}/json", item.id),
                        "name": format!("{} (JSON)", item.title),
                        "description": format!("Canonical WorksheetDocument JSON for {}", item.id),
                        "mimeType": "application/json"
                    }));
                    resources.push(json!({
                        "uri": format!("worksheet://{}/tex", item.id),
                        "name": format!("{} (LaTeX)", item.title),
                        "description": format!("Rendered LaTeX source for {}", item.id),
                        "mimeType": "application/x-tex"
                    }));
                }
                JsonRpcResponse::ok(id, json!({ "resources": resources }))
            }
            Err(err) => JsonRpcResponse::err(id, ERR_INTERNAL, err.to_string(), None),
        }
    }

    pub(super) fn handle_resources_read(
        &self,
        id: Value,
        params: Option<Value>,
    ) -> JsonRpcResponse {
        let read: ResourceReadParams = match params
            .ok_or_else(|| "Missing params for resources/read".to_string())
            .and_then(|v| serde_json::from_value(v).map_err(|e| format!("Invalid params: {e}")))
        {
            Ok(p) => p,
            Err(msg) => return JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
        };

        let uri = read.uri.trim();
        let Some(rest) = uri.strip_prefix("worksheet://") else {
            return JsonRpcResponse::err(
                id,
                ERR_INVALID_PARAMS,
                format!("Unsupported resource URI scheme: {uri}"),
                None,
            );
        };

        let (path_part, query_part) = match rest.split_once('?') {
            Some((p, q)) => (p, Some(q)),
            None => (rest, None),
        };

        if path_part == "list" {
            return match self.repo.list(None, None, None, None) {
                Ok(list) => {
                    let text = serde_json::to_string_pretty(&list).unwrap_or_else(|_| "[]".into());
                    JsonRpcResponse::ok(
                        id,
                        json!({
                            "contents": [{
                                "uri": uri,
                                "mimeType": "application/json",
                                "text": text,
                            }]
                        }),
                    )
                }
                Err(err) => JsonRpcResponse::err(id, ERR_INTERNAL, err.to_string(), None),
            };
        }

        let Some((ws_id, kind)) = path_part.split_once('/') else {
            return JsonRpcResponse::err(
                id,
                ERR_INVALID_PARAMS,
                format!("Invalid worksheet resource URI: {uri}"),
                None,
            );
        };

        match kind {
            "json" => match self.repo.get(ws_id) {
                Ok(doc) => {
                    let text = serde_json::to_string_pretty(&doc).unwrap_or_else(|_| "{}".into());
                    JsonRpcResponse::ok(
                        id,
                        json!({
                            "contents": [{
                                "uri": uri,
                                "mimeType": "application/json",
                                "text": text,
                            }]
                        }),
                    )
                }
                Err(StorageError::NotFound(msg)) => {
                    JsonRpcResponse::err(id, ERR_RESOURCE_NOT_FOUND, msg, None)
                }
                Err(err) => JsonRpcResponse::err(id, ERR_INTERNAL, err.to_string(), None),
            },
            "tex" => {
                let mode = match parse_mode_query(query_part) {
                    Ok(m) => m,
                    Err(msg) => return JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
                };
                let doc = match self.repo.get(ws_id) {
                    Ok(d) => d,
                    Err(StorageError::NotFound(msg)) => {
                        return JsonRpcResponse::err(id, ERR_RESOURCE_NOT_FOUND, msg, None);
                    }
                    Err(err) => {
                        return JsonRpcResponse::err(id, ERR_INTERNAL, err.to_string(), None);
                    }
                };
                match render_worksheet_latex(&doc, mode, None) {
                    Ok(tex) => JsonRpcResponse::ok(
                        id,
                        json!({
                            "contents": [{
                                "uri": uri,
                                "mimeType": "application/x-tex",
                                "text": tex,
                            }]
                        }),
                    ),
                    Err(err) => JsonRpcResponse::err(id, ERR_INTERNAL, err.to_string(), None),
                }
            }
            _ => JsonRpcResponse::err(
                id,
                ERR_INVALID_PARAMS,
                format!("Unsupported resource path in URI: {uri}"),
                None,
            ),
        }
    }
}

fn parse_mode_query(query: Option<&str>) -> Result<ExportMode, String> {
    let Some(q) = query else {
        return Ok(ExportMode::Student);
    };
    for pair in q.split('&') {
        if pair.is_empty() {
            continue;
        }
        if let Some((k, v)) = pair.split_once('=') {
            if k == "mode" {
                return match v {
                    "student" => Ok(ExportMode::Student),
                    "answer_key_inline" => Ok(ExportMode::AnswerKeyInline),
                    "answer_key_appendix" => Ok(ExportMode::AnswerKeyAppendix),
                    other => Err(format!(
                        "Invalid mode '{other}'. Expected one of: student, answer_key_inline, answer_key_appendix"
                    )),
                };
            }
        }
    }
    Ok(ExportMode::Student)
}
