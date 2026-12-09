use std::path::PathBuf;

use dmw_core::schema::WorksheetDocument;
use dmw_core::validate::{has_errors, validate_worksheet};
use dmw_latex::runner::compile_worksheet;
use dmw_latex::template::render_worksheet_latex;
use dmw_latex::workspace_files::{sync_compiled_outputs, sync_worksheet_tex};
use serde_json::{json, Value};

use super::args::{
    mode_suffix, parse_args, sanitize_filename, schema_value, storage_error_json, to_value,
    AddBlockArgs, AddBlocksBatchArgs, CompileWorksheetArgs, CreateWorksheetArgs, DeleteBlockArgs,
    ExportFormat, ExportWorksheetArgs, GetWorksheetArgs, ListWorksheetsArgs,
    RenderWorksheetPreviewArgs, ReorderBlocksArgs, ToolCallParams, UpdateBlockArgs,
    UpdateWorksheetMetadataArgs, ValidateWorksheetArgs,
};
use super::protocol::{JsonRpcResponse, ERR_INVALID_PARAMS};
use super::McpServer;

pub(super) fn tool_definitions() -> Vec<Value> {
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
            "name": "render_worksheet_preview",
            "description": "Compile a worksheet to PDF, render selected pages as PNG images (MCP image content blocks), and return structured layout telemetry (overflow warnings, block-to-page spans, and per-page whitespace metrics) for visual inspection.",
            "inputSchema": schema_value::<RenderWorksheetPreviewArgs>(),
        }),
        json!({
            "name": "export_worksheet",
            "description": "Export a worksheet as PDF, TeX, or both into output_dir.",
            "inputSchema": schema_value::<ExportWorksheetArgs>(),
        }),
    ]
}

impl McpServer {
    pub(super) fn handle_tools_call(&self, id: Value, params: Option<Value>) -> JsonRpcResponse {
        let call: ToolCallParams = match params
            .ok_or_else(|| "Missing params for tools/call".to_string())
            .and_then(|v| serde_json::from_value(v).map_err(|e| format!("Invalid params: {e}")))
        {
            Ok(c) => c,
            Err(msg) => return JsonRpcResponse::err(id, ERR_INVALID_PARAMS, msg, None),
        };

        let raw_args = call.arguments.unwrap_or_else(|| json!({}));

        if call.name == "render_worksheet_preview" {
            return match self.tool_render_worksheet_preview(raw_args) {
                Ok((content, is_error)) => JsonRpcResponse::ok(
                    id,
                    json!({
                        "content": content,
                        "isError": is_error
                    }),
                ),
                Err((code, msg)) => JsonRpcResponse::err(id, code, msg, None),
            };
        }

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
        let folder_id = match args.folder_path.as_deref() {
            Some(path) if !path.trim().is_empty() => match self.repo.ensure_folder_path(path) {
                Ok(fid) => fid,
                Err(err) => return Ok((storage_error_json(&err), true)),
            },
            _ => None,
        };
        let doc = WorksheetDocument::new(args.metadata, args.layout, args.blocks);
        match self.repo.create_in_folder(&doc, folder_id.as_deref()) {
            Ok(created) => {
                sync_worksheet_tex(&self.repo, &created);
                Ok((to_value(created)?, false))
            }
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
            Ok(updated) => {
                sync_worksheet_tex(&self.repo, &updated);
                Ok((to_value(updated)?, false))
            }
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
            Ok(updated) => {
                sync_worksheet_tex(&self.repo, &updated);
                Ok((to_value(updated)?, false))
            }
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
            Ok(updated) => {
                sync_worksheet_tex(&self.repo, &updated);
                Ok((to_value(updated)?, false))
            }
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
            Ok(updated) => {
                sync_worksheet_tex(&self.repo, &updated);
                Ok((to_value(updated)?, false))
            }
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_delete_block(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: DeleteBlockArgs = parse_args(raw_args)?;
        match self
            .repo
            .delete_block(&args.worksheet_id, args.expected_revision, &args.block_id)
        {
            Ok(updated) => {
                sync_worksheet_tex(&self.repo, &updated);
                Ok((to_value(updated)?, false))
            }
            Err(err) => Ok((storage_error_json(&err), true)),
        }
    }

    fn tool_reorder_blocks(&self, raw_args: Value) -> Result<(Value, bool), (i64, String)> {
        let args: ReorderBlocksArgs = parse_args(raw_args)?;
        match self
            .repo
            .reorder_blocks(&args.worksheet_id, args.expected_revision, &args.block_ids)
        {
            Ok(updated) => {
                sync_worksheet_tex(&self.repo, &updated);
                Ok((to_value(updated)?, false))
            }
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
        sync_compiled_outputs(&self.repo, &doc, args.mode, &result);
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
}
