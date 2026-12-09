//! JSON-RPC 2.0 Model Context Protocol (MCP) server over stdio.

mod args;
#[cfg(test)]
mod preview_tests;
mod preview_tool;
mod prompts;
mod protocol;
mod resources;
#[cfg(test)]
mod tests;
mod tools;
#[cfg(test)]
mod workspace_tests;

use std::io::{BufRead, Write};

use dmw_core::storage::WorksheetRepository;
use serde_json::{json, Value};

use prompts::prompt_definitions;
use protocol::{ERR_INTERNAL, ERR_METHOD_NOT_FOUND};
use tools::tool_definitions;

pub(crate) use protocol::ERR_PARSE;
#[allow(unused_imports)]
pub use protocol::{
    JsonRpcError, JsonRpcRequest, JsonRpcResponse, PROTOCOL_VERSION, SERVER_NAME, SERVER_VERSION,
};

pub struct McpServer {
    pub(super) repo: WorksheetRepository,
}

impl McpServer {
    pub fn new(repo: WorksheetRepository) -> Self {
        Self { repo }
    }

    fn is_mcp_enabled(&self) -> bool {
        let path = self
            .repo
            .db_path()
            .parent()
            .map(|dir| dir.join("settings.json"))
            .unwrap_or_else(dmw_core::settings::settings_path);
        dmw_core::settings::load_settings_from(&path).mcp_enabled
    }

    /// Runs the newline-delimited JSON-RPC 2.0 loop over `reader` and `writer`.
    pub fn run_stdio<R: BufRead, W: Write>(&self, reader: R, mut writer: W) -> std::io::Result<()> {
        for line_res in reader.lines() {
            let line = line_res?;
            if line.trim().is_empty() {
                continue;
            }
            if let Some(reply) = self.handle_line(&line) {
                writeln!(writer, "{reply}")?;
                writer.flush()?;
            }
        }
        Ok(())
    }

    /// Parses one JSON-RPC line and returns an optional serialized JSON response.
    pub fn handle_line(&self, line: &str) -> Option<String> {
        let req: JsonRpcRequest = match serde_json::from_str(line) {
            Ok(r) => r,
            Err(err) => {
                let resp = JsonRpcResponse::err(
                    Value::Null,
                    ERR_PARSE,
                    format!("Invalid JSON: {err}"),
                    None,
                );
                return serde_json::to_string(&resp).ok();
            }
        };

        self.handle_request(req)
            .and_then(|resp| serde_json::to_string(&resp).ok())
    }

    /// Dispatches a parsed JSON-RPC request. Returns `None` for notifications.
    pub fn handle_request(&self, req: JsonRpcRequest) -> Option<JsonRpcResponse> {
        // Notifications have no id (or are explicitly `notifications/*`) and receive no response.
        if req.method == "notifications/initialized" || req.id.is_none() {
            return None;
        }
        let id = req.id.unwrap_or(Value::Null);

        match req.method.as_str() {
            "initialize" => Some(JsonRpcResponse::ok(
                id,
                json!({
                    "protocolVersion": PROTOCOL_VERSION,
                    "serverInfo": {
                        "name": SERVER_NAME,
                        "version": SERVER_VERSION,
                    },
                    "capabilities": {
                        "tools": {},
                        "resources": {},
                        "prompts": {},
                    }
                }),
            )),
            "ping" => Some(JsonRpcResponse::ok(id, json!({}))),
            "tools/list" => Some(JsonRpcResponse::ok(
                id,
                json!({ "tools": tool_definitions() }),
            )),
            "tools/call" => {
                if !self.is_mcp_enabled() {
                    return Some(JsonRpcResponse::ok(
                        id,
                        json!({
                            "content": [{
                                "type": "text",
                                "text": "AI Agent (MCP) access is currently turned Off in DailyMasteryWorksheet. Turn it On under 'Connect AI Agent (MCP)' to allow agent access."
                            }],
                            "isError": true
                        }),
                    ));
                }
                let _ = self.repo.sync_workspace();
                Some(self.handle_tools_call(id, req.params))
            }
            "resources/list" => {
                let _ = self.repo.sync_workspace();
                Some(self.handle_resources_list(id))
            }
            "resources/templates/list" => Some(JsonRpcResponse::ok(
                id,
                json!({
                    "resourceTemplates": [
                        {
                            "uriTemplate": "worksheet://{id}/json",
                            "name": "Worksheet JSON",
                            "description": "Canonical JSON representation of a worksheet document",
                            "mimeType": "application/json"
                        },
                        {
                            "uriTemplate": "worksheet://{id}/tex",
                            "name": "Worksheet LaTeX",
                            "description": "Rendered LaTeX source of a worksheet (optional ?mode=student|answer_key_inline|answer_key_appendix)",
                            "mimeType": "application/x-tex"
                        }
                    ]
                }),
            )),
            "resources/read" => {
                if !self.is_mcp_enabled() {
                    return Some(JsonRpcResponse::err(
                        id,
                        ERR_INTERNAL,
                        "AI Agent (MCP) access is currently turned Off in DailyMasteryWorksheet.",
                        None,
                    ));
                }
                let _ = self.repo.sync_workspace();
                Some(self.handle_resources_read(id, req.params))
            }
            "prompts/list" => Some(JsonRpcResponse::ok(
                id,
                json!({ "prompts": prompt_definitions() }),
            )),
            "prompts/get" => Some(self.handle_prompts_get(id, req.params)),
            other => Some(JsonRpcResponse::err(
                id,
                ERR_METHOD_NOT_FOUND,
                format!("Method not found: {other}"),
                None,
            )),
        }
    }
}
