//! JSON-RPC 2.0 Model Context Protocol (MCP) server over stdio.

use std::io::{BufRead, Write};
use std::path::PathBuf;

use dmw_core::schema::{Block, ExportMode, LayoutConfig, WorksheetDocument, WorksheetMetadata};
use dmw_core::storage::{StorageError, WorksheetRepository};
use dmw_core::validate::{has_errors, validate_worksheet};
use dmw_latex::runner::compile_worksheet;
use dmw_latex::template::render_worksheet_latex;
use schemars::{schema_for, JsonSchema};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

pub const PROTOCOL_VERSION: &str = "2024-11-05";
pub const SERVER_NAME: &str = "dmw-mcp";
pub const SERVER_VERSION: &str = env!("CARGO_PKG_VERSION");

pub(crate) const ERR_PARSE: i64 = -32700;
const ERR_METHOD_NOT_FOUND: i64 = -32601;
const ERR_INVALID_PARAMS: i64 = -32602;
const ERR_INTERNAL: i64 = -32603;
const ERR_RESOURCE_NOT_FOUND: i64 = -32002;

#[derive(Debug, Deserialize)]
pub struct JsonRpcRequest {
    #[allow(dead_code)]
    pub jsonrpc: Option<String>,
    pub id: Option<Value>,
    pub method: String,
    #[serde(default)]
    pub params: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct JsonRpcResponse {
    pub jsonrpc: &'static str,
    pub id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<JsonRpcError>,
}

#[derive(Debug, Serialize)]
pub struct JsonRpcError {
    pub code: i64,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
}

impl JsonRpcResponse {
    fn ok(id: Value, result: Value) -> Self {
        Self {
            jsonrpc: "2.0",
            id,
            result: Some(result),
            error: None,
        }
    }

    pub(crate) fn err(
        id: Value,
        code: i64,
        message: impl Into<String>,
        data: Option<Value>,
    ) -> Self {
        Self {
            jsonrpc: "2.0",
            id,
            result: None,
            error: Some(JsonRpcError {
                code,
                message: message.into(),
                data,
            }),
        }
    }
}

#[derive(Debug, Deserialize, JsonSchema)]
struct ListWorksheetsArgs {
    #[serde(default)]
    query: Option<String>,
    #[serde(default)]
    subject: Option<String>,
    #[serde(default)]
    tag: Option<String>,
    #[serde(default)]
    limit: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct GetWorksheetArgs {
    worksheet_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct CreateWorksheetArgs {
    metadata: WorksheetMetadata,
    #[serde(default)]
    layout: Option<LayoutConfig>,
    #[serde(default)]
    blocks: Vec<Block>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateWorksheetMetadataArgs {
    worksheet_id: String,
    #[serde(default)]
    expected_revision: Option<i64>,
    #[serde(default)]
    metadata: Option<WorksheetMetadata>,
    #[serde(default)]
    layout: Option<LayoutConfig>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct AddBlockArgs {
    worksheet_id: String,
    #[serde(default)]
    expected_revision: Option<i64>,
    block: Block,
    #[serde(default)]
    index: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct AddBlocksBatchArgs {
    worksheet_id: String,
    #[serde(default)]
    expected_revision: Option<i64>,
    blocks: Vec<Block>,
    #[serde(default)]
    index: Option<usize>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateBlockArgs {
    worksheet_id: String,
    #[serde(default)]
    expected_revision: Option<i64>,
    block_id: String,
    block: Block,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct DeleteBlockArgs {
    worksheet_id: String,
    #[serde(default)]
    expected_revision: Option<i64>,
    block_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct ReorderBlocksArgs {
    worksheet_id: String,
    #[serde(default)]
    expected_revision: Option<i64>,
    block_ids: Vec<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct ValidateWorksheetArgs {
    worksheet_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct CompileWorksheetArgs {
    worksheet_id: String,
    #[serde(default)]
    mode: ExportMode,
    #[serde(default)]
    interactive_forms: Option<bool>,
}

#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize, JsonSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum ExportFormat {
    #[default]
    Pdf,
    Tex,
    Both,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct ExportWorksheetArgs {
    worksheet_id: String,
    #[serde(default)]
    mode: ExportMode,
    #[serde(default)]
    format: ExportFormat,
    #[serde(default)]
    interactive_forms: Option<bool>,
    output_dir: String,
}

#[derive(Debug, Deserialize)]
struct ToolCallParams {
    name: String,
    #[serde(default)]
    arguments: Option<Value>,
}

#[derive(Debug, Deserialize)]
struct ResourceReadParams {
    uri: String,
}

#[derive(Debug, Deserialize)]
struct PromptGetParams {
    name: String,
    #[serde(default)]
    arguments: Option<serde_json::Map<String, Value>>,
}

pub struct McpServer {
    repo: WorksheetRepository,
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
                Some(self.handle_tools_call(id, req.params))
            }
            "resources/list" => Some(self.handle_resources_list(id)),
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

    fn handle_tools_call(&self, id: Value, params: Option<Value>) -> JsonRpcResponse {
        let call: ToolCallParams = match params
            .ok_or_else(|| "Missing params for tools/call".to_string())
            .and_then(|v| serde_json::from_value(v).map_err(|e| format!("Invalid params: {e}")))
        {
            Ok(c) => c,
            Err(msg) => return JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
        };

        let raw_args = call.arguments.unwrap_or_else(|| json!({}));

        let outcome: Result<(Value, bool), (i64, String)> = match call.name.as_str() {
            "list_worksheets" => self.tool_list_worksheets(raw_args),
            "get_worksheet" => self.tool_get_worksheet(raw_args),
            "create_worksheet" => self.tool_create_worksheet(raw_args),
            "update_worksheet_metadata" => self.tool_update_worksheet_metadata(raw_args),
            "add_block" => self.tool_add_block(raw_args),
            "add_blocks_batch" => self.tool_add_blocks_batch(raw_args),
            "update_block" => self.tool_update_block(raw_args),
            "delete_block" => self.tool_delete_block(raw_args),
            "reorder_blocks" => self.tool_reorder_blocks(raw_args),
            "validate_worksheet" => self.tool_validate_worksheet(raw_args),
            "compile_worksheet" => self.tool_compile_worksheet(raw_args),
            "export_worksheet" => self.tool_export_worksheet(raw_args),
            unknown => Err((ERR_INVALID_PARAMS, format!("Unknown tool: {unknown}"))),
        };

        match outcome {
            Ok((payload, is_error)) => {
                let text =
                    serde_json::to_string_pretty(&payload).unwrap_or_else(|_| payload.to_string());
                JsonRpcResponse::ok(
                    id,
                    json!({
                        "content": [{ "type": "text", "text": text }],
                        "isError": is_error
                    }),
                )
            }
            Err((code, msg)) => JsonRpcResponse::err(id, code, msg, None),
        }
    }

    fn tool_list_worksheets(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: ListWorksheetsArgs = parse_args(raw_args)?;
        match self.repo.list(
            args.query.as_deref(),
            args.subject.as_deref(),
            args.tag.as_deref(),
            args.limit,
        ) {
            Ok(worksheets) => Ok((
                json!({
                    "count": worksheets.len(),
                    "worksheets": worksheets,
                }),
                false,
            )),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_get_worksheet(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: GetWorksheetArgs = parse_args(raw_args)?;
        match self.repo.get(&args.worksheet_id) {
            Ok(doc) => Ok((to_value(doc)?, false)),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_create_worksheet(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: CreateWorksheetArgs = parse_args(raw_args)?;
        let doc = WorksheetDocument::new(args.metadata, args.layout, args.blocks);
        match self.repo.create(&doc) {
            Ok(created) => Ok((to_value(created)?, false)),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_update_worksheet_metadata(
        &self,
        raw_args: Value,
    ) -> Result<(Value, bool), (i64, String)> {
        let args: UpdateWorksheetMetadataArgs = parse_args(raw_args)?;
        match self.repo.update_metadata(
            &args.worksheet_id,
            args.expected_revision,
            args.metadata,
            args.layout,
        ) {
            Ok(updated) => Ok((to_value(updated)?, false)),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_add_block(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: AddBlockArgs = parse_args(raw_args)?;
        match self.repo.add_blocks(
            &args.worksheet_id,
            args.expected_revision,
            vec![args.block],
            args.index,
        ) {
            Ok(updated) => Ok((to_value(updated)?, false)),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_add_blocks_batch(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: AddBlocksBatchArgs = parse_args(raw_args)?;
        match self.repo.add_blocks(
            &args.worksheet_id,
            args.expected_revision,
            args.blocks,
            args.index,
        ) {
            Ok(updated) => Ok((to_value(updated)?, false)),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_update_block(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: UpdateBlockArgs = parse_args(raw_args)?;
        match self.repo.update_block(
            &args.worksheet_id,
            args.expected_revision,
            &args.block_id,
            args.block,
        ) {
            Ok(updated) => Ok((to_value(updated)?, false)),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_delete_block(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: DeleteBlockArgs = parse_args(raw_args)?;
        match self
            .repo
            .delete_block(&args.worksheet_id, args.expected_revision, &args.block_id)
        {
            Ok(updated) => Ok((to_value(updated)?, false)),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_reorder_blocks(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: ReorderBlocksArgs = parse_args(raw_args)?;
        match self
            .repo
            .reorder_blocks(&args.worksheet_id, args.expected_revision, &args.block_ids)
        {
            Ok(updated) => Ok((to_value(updated)?, false)),
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_validate_worksheet(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: ValidateWorksheetArgs = parse_args(raw_args)?;
        let doc = match self.repo.get(&args.worksheet_id) {
            Ok(d) => d,
            Err(err) => return Ok((storage_error_json(&err), true)),
        };
        let diagnostics = validate_worksheet(&doc);
        let valid = !has_errors(&diagnostics);
        Ok((
            json!({
                "worksheet_id": doc.id,
                "revision": doc.revision,
                "valid": valid,
                "diagnostics": diagnostics,
            }),
            false,
        ))
    }

    fn tool_compile_worksheet(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: CompileWorksheetArgs = parse_args(raw_args)?;
        let doc = match self.repo.get(&args.worksheet_id) {
            Ok(d) => d,
            Err(err) => return Ok((storage_error_json(&err), true)),
        };
        let result = compile_worksheet(&doc, args.mode, args.interactive_forms);
        let is_err = !result.ok;
        Ok((to_value(result)?, is_err))
    }

    fn tool_export_worksheet(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: ExportWorksheetArgs = parse_args(raw_args)?;
        let doc = match self.repo.get(&args.worksheet_id) {
            Ok(d) => d,
            Err(err) => return Ok((storage_error_json(&err), true)),
        };

        let out_dir = PathBuf::from(&args.output_dir);
        if let Err(err) = std::fs::create_dir_all(&out_dir) {
            return Ok((
                json!({
                    "ok": false,
                    "error": format!("Failed to create output_dir '{}': {err}", args.output_dir),
                }),
                true,
            ));
        }

        let stem = format!(
            "{}_{}",
            sanitize_filename(&doc.metadata.title, &doc.id),
            mode_suffix(args.mode)
        );

        match args.format {
            ExportFormat::Tex => {
                let diagnostics = validate_worksheet(&doc);
                if has_errors(&diagnostics) {
                    return Ok((
                        json!({
                            "ok": false,
                            "worksheet_id": doc.id,
                            "mode": args.mode,
                            "format": args.format,
                            "diagnostics": diagnostics,
                        }),
                        true,
                    ));
                }
                let tex_source =
                    match render_worksheet_latex(&doc, args.mode, args.interactive_forms) {
                        Ok(s) => s,
                        Err(err) => {
                            return Ok((
                                json!({
                                    "ok": false,
                                    "error": format!("LaTeX template error: {err}"),
                                }),
                                true,
                            ));
                        }
                    };
                let tex_dest = out_dir.join(format!("{stem}.tex"));
                if let Err(err) = std::fs::write(&tex_dest, &tex_source) {
                    return Ok((
                        json!({
                            "ok": false,
                            "error": format!("Failed to write '{}': {err}", tex_dest.display()),
                        }),
                        true,
                    ));
                }
                Ok((
                    json!({
                        "ok": true,
                        "worksheet_id": doc.id,
                        "mode": args.mode,
                        "format": args.format,
                        "tex_path": tex_dest.to_string_lossy(),
                        "pdf_path": Value::Null,
                        "diagnostics": diagnostics,
                    }),
                    false,
                ))
            }
            ExportFormat::Pdf | ExportFormat::Both => {
                let compile = compile_worksheet(&doc, args.mode, args.interactive_forms);
                if !compile.ok {
                    return Ok((
                        json!({
                            "ok": false,
                            "worksheet_id": doc.id,
                            "mode": args.mode,
                            "format": args.format,
                            "diagnostics": compile.diagnostics,
                        }),
                        true,
                    ));
                }

                let pdf_src = match compile.pdf_path.as_deref() {
                    Some(p) => PathBuf::from(p),
                    None => {
                        return Ok((
                            json!({
                                "ok": false,
                                "error": "Compilation succeeded without producing a PDF path.",
                            }),
                            true,
                        ));
                    }
                };
                let pdf_dest = out_dir.join(format!("{stem}.pdf"));
                if let Err(err) = std::fs::copy(&pdf_src, &pdf_dest) {
                    return Ok((
                        json!({
                            "ok": false,
                            "error": format!("Failed to copy PDF to '{}': {err}", pdf_dest.display()),
                        }),
                        true,
                    ));
                }

                let tex_path_out = if args.format == ExportFormat::Both {
                    let tex_dest = out_dir.join(format!("{stem}.tex"));
                    if let Err(err) = std::fs::write(&tex_dest, &compile.tex_source) {
                        return Ok((
                            json!({
                                "ok": false,
                                "error": format!("Failed to write '{}': {err}", tex_dest.display()),
                            }),
                            true,
                        ));
                    }
                    Some(tex_dest.to_string_lossy().to_string())
                } else {
                    None
                };

                Ok((
                    json!({
                        "ok": true,
                        "worksheet_id": doc.id,
                        "mode": args.mode,
                        "format": args.format,
                        "tex_path": tex_path_out,
                        "pdf_path": pdf_dest.to_string_lossy(),
                        "page_count": compile.page_count,
                        "acroform_field_count": compile.acroform_field_count,
                        "diagnostics": compile.diagnostics,
                    }),
                    false,
                ))
            }
        }
    }

    fn handle_resources_list(&self, id: Value) -> JsonRpcResponse {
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

    fn handle_resources_read(&self, id: Value, params: Option<Value>) -> JsonRpcResponse {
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

    fn handle_prompts_get(&self, id: Value, params: Option<Value>) -> JsonRpcResponse {
        let req: PromptGetParams = match params
            .ok_or_else(|| "Missing params for prompts/get".to_string())
            .and_then(|v| serde_json::from_value(v).map_err(|e| format!("Invalid params: {e}")))
        {
            Ok(p) => p,
            Err(msg) => return JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
        };

        let args = req.arguments.unwrap_or_default();
        match render_prompt(&req.name, &args) {
            Ok((description, text)) => JsonRpcResponse::ok(
                id,
                json!({
                    "description": description,
                    "messages": [
                        {
                            "role": "user",
                            "content": {
                                "type": "text",
                                "text": text,
                            }
                        }
                    ]
                }),
            ),
            Err(msg) => JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
        }
    }
}

fn parse_args<T: for<'de> Deserialize<'de>>(raw: Value) -> Result<T, (i64, String)> {
    serde_json::from_value(raw)
        .map_err(|e| (ERR_INVALID_PARAMS, format!("Invalid tool arguments: {e}")))
}

fn to_value<T: Serialize>(v: T) -> Result<Value, (i64, String)> {
    serde_json::to_value(v).map_err(|e| (ERR_INTERNAL, format!("Serialization error: {e}")))
}

fn storage_error_json(err: &StorageError) -> Value {
    match err {
        StorageError::RevisionConflict { expected, actual } => json!({
            "error": err.to_string(),
            "code": "revision_conflict",
            "expected_revision": expected,
            "actual_revision": actual,
        }),
        StorageError::NotFound(id) => json!({
            "error": err.to_string(),
            "code": "not_found",
            "worksheet_id": id,
        }),
        StorageError::BlockNotFound(bid) => json!({
            "error": err.to_string(),
            "code": "block_not_found",
            "block_id": bid,
        }),
        _ => json!({
            "error": err.to_string(),
            "code": "storage_error",
        }),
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

fn mode_suffix(mode: ExportMode) -> &'static str {
    match mode {
        ExportMode::Student => "student",
        ExportMode::AnswerKeyInline => "answer_key_inline",
        ExportMode::AnswerKeyAppendix => "answer_key_appendix",
    }
}

fn sanitize_filename(title: &str, fallback_id: &str) -> String {
    let mut out = String::new();
    let mut prev_underscore = false;
    for ch in title.chars() {
        if ch.is_ascii_alphanumeric() {
            out.push(ch.to_ascii_lowercase());
            prev_underscore = false;
        } else if !prev_underscore && !out.is_empty() {
            out.push('_');
            prev_underscore = true;
        }
    }
    let trimmed = out.trim_matches('_');
    if trimmed.is_empty() {
        fallback_id.to_string()
    } else {
        trimmed.to_string()
    }
}

fn schema_value<T: JsonSchema>() -> Value {
    serde_json::to_value(schema_for!(T)).unwrap_or_else(|_| json!({ "type": "object" }))
}

fn tool_definitions() -> Vec<Value> {
    vec![
        json!({
            "name": "list_worksheets",
            "description": "List stored worksheets with optional substring query, subject, tag, and limit filters.",
            "inputSchema": schema_value::<ListWorksheetsArgs>(),
        }),
        json!({
            "name": "get_worksheet",
            "description": "Retrieve a full WorksheetDocument by worksheet_id.",
            "inputSchema": schema_value::<GetWorksheetArgs>(),
        }),
        json!({
            "name": "create_worksheet",
            "description": "Create and persist a new WorksheetDocument with metadata, optional layout, and optional initial blocks.",
            "inputSchema": schema_value::<CreateWorksheetArgs>(),
        }),
        json!({
            "name": "update_worksheet_metadata",
            "description": "Update worksheet metadata and/or layout with optional optimistic concurrency check via expected_revision.",
            "inputSchema": schema_value::<UpdateWorksheetMetadataArgs>(),
        }),
        json!({
            "name": "add_block",
            "description": "Insert a single typed block into a worksheet at an optional index.",
            "inputSchema": schema_value::<AddBlockArgs>(),
        }),
        json!({
            "name": "add_blocks_batch",
            "description": "Atomically insert multiple typed blocks into a worksheet at an optional index.",
            "inputSchema": schema_value::<AddBlocksBatchArgs>(),
        }),
        json!({
            "name": "update_block",
            "description": "Replace an existing block identified by block_id in a worksheet.",
            "inputSchema": schema_value::<UpdateBlockArgs>(),
        }),
        json!({
            "name": "delete_block",
            "description": "Remove an existing block identified by block_id from a worksheet.",
            "inputSchema": schema_value::<DeleteBlockArgs>(),
        }),
        json!({
            "name": "reorder_blocks",
            "description": "Reorder blocks in a worksheet according to the provided block_ids list.",
            "inputSchema": schema_value::<ReorderBlocksArgs>(),
        }),
        json!({
            "name": "validate_worksheet",
            "description": "Run structural, math-delimiter, reference, and LaTeX safety validation on a worksheet.",
            "inputSchema": schema_value::<ValidateWorksheetArgs>(),
        }),
        json!({
            "name": "compile_worksheet",
            "description": "Validate, generate LaTeX, and compile a worksheet to PDF in the specified mode.",
            "inputSchema": schema_value::<CompileWorksheetArgs>(),
        }),
        json!({
            "name": "export_worksheet",
            "description": "Export a worksheet as PDF, TeX, or both into output_dir.",
            "inputSchema": schema_value::<ExportWorksheetArgs>(),
        }),
    ]
}

fn prompt_definitions() -> Vec<Value> {
    vec![
        json!({
            "name": "daily_mastery_drill",
            "description": "Generate a focused STEM daily mastery practice worksheet with paired questions and step-by-step answers.",
            "arguments": [
                {
                    "name": "topic",
                    "description": "Core STEM topic or learning objective for the drill (e.g., 'Integration by Parts', 'Stoichiometry').",
                    "required": true
                },
                {
                    "name": "subject",
                    "description": "Academic subject area (e.g., 'Mathematics', 'Physics', 'Chemistry'). Defaults to 'STEM'.",
                    "required": false
                },
                {
                    "name": "question_count",
                    "description": "Target number of practice questions to generate. Defaults to 6.",
                    "required": false
                },
                {
                    "name": "difficulty",
                    "description": "Difficulty profile (e.g., 'foundational', 'intermediate', 'challenging', or 'progressive'). Defaults to 'progressive'.",
                    "required": false
                }
            ]
        }),
        json!({
            "name": "worked_example_sheet",
            "description": "Generate a guided STEM worked-example study sheet pairing annotated solutions with follow-up practice.",
            "arguments": [
                {
                    "name": "topic",
                    "description": "Core STEM topic to teach through worked examples (e.g., 'Eigenvalues and Eigenvectors').",
                    "required": true
                },
                {
                    "name": "subject",
                    "description": "Academic subject area (e.g., 'Mathematics', 'Physics', 'Computer Science'). Defaults to 'STEM'.",
                    "required": false
                }
            ]
        }),
        json!({
            "name": "exam_review_set",
            "description": "Generate a timed STEM exam review problem set with point allocations, synthesis problems, and full answer keys.",
            "arguments": [
                {
                    "name": "topic",
                    "description": "Unit or exam coverage topic (e.g., 'Electromagnetism', 'Multivariable Calculus Midterm').",
                    "required": true
                },
                {
                    "name": "subject",
                    "description": "Academic subject area (e.g., 'Physics', 'Mathematics', 'Chemistry'). Defaults to 'STEM'.",
                    "required": false
                },
                {
                    "name": "duration",
                    "description": "Target completion time for the review set (e.g., '45 minutes', '60 minutes'). Defaults to '45 minutes'.",
                    "required": false
                }
            ]
        }),
    ]
}

fn prompt_arg(args: &serde_json::Map<String, Value>, key: &str) -> Option<String> {
    args.get(key).and_then(|v| match v {
        Value::String(s) => {
            let trimmed = s.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    })
}

fn render_prompt(
    name: &str,
    args: &serde_json::Map<String, Value>,
) -> Result<(&'static str, String), String> {
    match name {
        "daily_mastery_drill" => {
            let topic = prompt_arg(args, "topic")
                .ok_or_else(|| "Missing required prompt argument: topic".to_string())?;
            let subject = prompt_arg(args, "subject").unwrap_or_else(|| "STEM".to_string());
            let question_count =
                prompt_arg(args, "question_count").unwrap_or_else(|| "6".to_string());
            let difficulty =
                prompt_arg(args, "difficulty").unwrap_or_else(|| "progressive".to_string());

            let text = format!(
                "Create a Daily Mastery Drill worksheet in DailyMasteryWorksheet using the MCP tools.\n\
                 \n\
                 Parameters:\n\
                 - Topic: {topic}\n\
                 - Subject: {subject}\n\
                 - Question count: {question_count}\n\
                 - Difficulty: {difficulty}\n\
                 \n\
                 Workflow:\n\
                 1. Call `create_worksheet` with clear metadata (title, subject, and relevant tags).\n\
                 2. Call `add_blocks_batch` to populate the worksheet with:\n\
                    - Logical `section` blocks grouping warm-up, core practice, and mastery check items.\n\
                    - {question_count} `question` blocks using valid LaTeX math delimiters (`$...$` for inline math, `$$...$$` for display math) and clear point values.\n\
                    - Matching `answer` blocks referencing each question's `question_id`, with concise `steps` and a clear `final_answer`.\n\
                 3. Call `validate_worksheet` and fix any diagnostics until `valid` is true."
            );

            Ok((
                "Focused STEM daily mastery practice drill with paired questions and step-by-step solutions.",
                text,
            ))
        }
        "worked_example_sheet" => {
            let topic = prompt_arg(args, "topic")
                .ok_or_else(|| "Missing required prompt argument: topic".to_string())?;
            let subject = prompt_arg(args, "subject").unwrap_or_else(|| "STEM".to_string());

            let text = format!(
                "Create a Worked Example Study Sheet in DailyMasteryWorksheet using the MCP tools.\n\
                 \n\
                 Parameters:\n\
                 - Topic: {topic}\n\
                 - Subject: {subject}\n\
                 \n\
                 Workflow:\n\
                 1. Call `create_worksheet` with clear metadata (title, subject, and relevant tags).\n\
                 2. Call `add_blocks_batch` to structure the sheet with:\n\
                    - A brief conceptual overview (`section` + instructional notes/formulas using valid LaTeX math delimiters `$...$` / `$$...$$`).\n\
                    - 2-3 fully worked examples showing step-by-step reasoning and highlighting common pitfalls.\n\
                    - 3-4 guided \"Try It Yourself\" `question` blocks paired with matching `answer` blocks (`question_id`, `steps`, `final_answer`).\n\
                 3. Call `validate_worksheet` and resolve any diagnostics until `valid` is true."
            );

            Ok((
                "Guided STEM worked-example study sheet pairing annotated solutions with follow-up practice.",
                text,
            ))
        }
        "exam_review_set" => {
            let topic = prompt_arg(args, "topic")
                .ok_or_else(|| "Missing required prompt argument: topic".to_string())?;
            let subject = prompt_arg(args, "subject").unwrap_or_else(|| "STEM".to_string());
            let duration = prompt_arg(args, "duration").unwrap_or_else(|| "45 minutes".to_string());

            let text = format!(
                "Create a timed Exam Review Set in DailyMasteryWorksheet using the MCP tools.\n\
                 \n\
                 Parameters:\n\
                 - Topic: {topic}\n\
                 - Subject: {subject}\n\
                 - Target duration: {duration}\n\
                 \n\
                 Workflow:\n\
                 1. Call `create_worksheet` with exam-style metadata (title, subject, tags, and duration context).\n\
                 2. Call `add_blocks_batch` to build a balanced review set calibrated for {duration}:\n\
                    - Organize into `section` blocks (e.g., Concept Check, Core Problem Solving, Synthesis & Application).\n\
                    - Assign realistic `points` to every `question` block so the total reflects the {duration} scope.\n\
                    - Include complete `answer` blocks linked via `question_id` with rubric-ready `steps` and `final_answer` using valid LaTeX math (`$...$` / `$$...$$`).\n\
                 3. Call `validate_worksheet` and resolve any diagnostics until `valid` is true."
            );

            Ok((
                "Timed STEM exam review problem set with point allocations and rubric-ready solutions.",
                text,
            ))
        }
        unknown => Err(format!("Unknown prompt: {unknown}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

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
        assert_eq!(tools.len(), 12);
        let tool_names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert!(tool_names.contains(&"create_worksheet"));
        assert!(tool_names.contains(&"add_blocks_batch"));
        assert!(tool_names.contains(&"validate_worksheet"));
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
}
