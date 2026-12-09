use std::path::Path;

use dmw_core::assets::{is_inline_svg, resolve_worksheet_asset};
use dmw_core::schema::{Block, Diagnostic, DiagnosticSeverity, DiagramKind, WorksheetDocument};
use sha2::{Digest, Sha256};

/// Returns the staged filename that LaTeX `\includegraphics` should reference for
/// a diagram of the given `kind` and `source`.
///
/// - For `DiagramKind::Tikz`, returns `None` (rendered inline as TikZ).
/// - For inline `<svg>...</svg>` markup, returns a deterministic `inline_svg_<hash>.pdf`.
/// - For `.svg` file paths, returns the same relative path with a `.pdf` extension
///   (converted via `svg2pdf` during staging).
/// - For raster image paths (`.png`, `.jpg`, `.jpeg`, `.pdf`), returns the normalized
///   forward-slash relative path.
pub fn diagram_staged_filename(kind: DiagramKind, source: &str) -> Option<String> {
    let trimmed = source.trim();
    match kind {
        DiagramKind::Tikz => None,
        DiagramKind::Svg => {
            if is_inline_svg(trimmed) {
                let mut hasher = Sha256::new();
                hasher.update(trimmed.as_bytes());
                let digest = hasher.finalize();
                let short_hex: String = digest.iter().take(8).map(|b| format!("{b:02x}")).collect();
                Some(format!("inline_svg_{short_hex}.pdf"))
            } else {
                Some(svg_path_to_pdf_path(trimmed))
            }
        }
        DiagramKind::Image => {
            if trimmed.to_ascii_lowercase().ends_with(".svg") {
                Some(svg_path_to_pdf_path(trimmed))
            } else {
                Some(trimmed.replace('\\', "/"))
            }
        }
    }
}

fn svg_path_to_pdf_path(rel: &str) -> String {
    let normalized = rel.replace('\\', "/");
    let lower = normalized.to_ascii_lowercase();
    if lower.ends_with(".svg") {
        let stem = &normalized[..normalized.len() - 4];
        format!("{stem}.pdf")
    } else {
        format!("{normalized}.pdf")
    }
}

/// Converts raw SVG markup bytes into crisp vector PDF bytes using `svg2pdf`.
pub fn convert_svg_bytes_to_pdf(svg_bytes: &[u8]) -> Result<Vec<u8>, String> {
    let mut options = svg2pdf::usvg::Options::default();
    options.fontdb_mut().load_system_fonts();
    let tree = svg2pdf::usvg::Tree::from_data(svg_bytes, &options)
        .map_err(|err| format!("Failed to parse SVG: {err}"))?;
    svg2pdf::to_pdf(
        &tree,
        svg2pdf::ConversionOptions::default(),
        svg2pdf::PageOptions::default(),
    )
    .map_err(|err| format!("Failed to convert SVG to PDF: {err}"))
}

#[derive(Debug, Clone)]
pub struct DiagramAssetRef {
    pub block_id: String,
    pub kind: DiagramKind,
    pub source: String,
}

/// Collects all non-TikZ diagram asset references across a worksheet
/// (both standalone `DiagramBlock`s and `EmbeddedDiagram`s attached to any block).
pub fn collect_diagram_assets(doc: &WorksheetDocument) -> Vec<DiagramAssetRef> {
    let mut refs = Vec::new();
    for block in &doc.blocks {
        if let Block::Diagram(dg) = block {
            if dg.kind != DiagramKind::Tikz {
                refs.push(DiagramAssetRef {
                    block_id: dg.id.clone(),
                    kind: dg.kind,
                    source: dg.source.clone(),
                });
            }
        }
        for ed in block.embedded_diagrams() {
            if ed.kind != DiagramKind::Tikz {
                refs.push(DiagramAssetRef {
                    block_id: block.id().to_string(),
                    kind: ed.kind,
                    source: ed.source.clone(),
                });
            }
        }
    }
    refs
}

/// Computes a deterministic fingerprint over all referenced worksheet assets so
/// replacing an image file invalidates the PDF build cache even if the `.tex`
/// source string did not change.
pub fn compute_assets_fingerprint(doc: &WorksheetDocument) -> String {
    let refs = collect_diagram_assets(doc);
    if refs.is_empty() {
        return String::new();
    }
    let mut hasher = Sha256::new();
    for item in refs {
        hasher.update(item.source.as_bytes());
        hasher.update(b"\0");
        if !is_inline_svg(&item.source) {
            if let Ok(path) = resolve_worksheet_asset(&doc.id, &item.source) {
                if let Ok(bytes) = std::fs::read(&path) {
                    hasher.update(&bytes);
                }
            }
        }
        hasher.update(b"\n");
    }
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// Stages all diagram assets referenced by `doc` into `build_tmp_dir`, converting
/// `.svg` files and inline `<svg>` markup to vector `.pdf` files via `svg2pdf`.
pub fn stage_worksheet_assets(doc: &WorksheetDocument, build_tmp_dir: &Path) -> Vec<Diagnostic> {
    let mut diagnostics = Vec::new();
    let refs = collect_diagram_assets(doc);

    for item in refs {
        let Some(staged_rel) = diagram_staged_filename(item.kind, &item.source) else {
            continue;
        };
        let dest_path = build_tmp_dir.join(&staged_rel);
        if let Some(parent) = dest_path.parent() {
            if let Err(err) = std::fs::create_dir_all(parent) {
                diagnostics.push(Diagnostic {
                    block_id: Some(item.block_id.clone()),
                    severity: DiagnosticSeverity::Error,
                    message: format!("Failed to create asset staging directory: {err}"),
                    tex_line: None,
                    hint: None,
                });
                continue;
            }
        }

        if item.kind == DiagramKind::Svg && is_inline_svg(&item.source) {
            match convert_svg_bytes_to_pdf(item.source.as_bytes()) {
                Ok(pdf_bytes) => {
                    if let Err(err) = std::fs::write(&dest_path, pdf_bytes) {
                        diagnostics.push(Diagnostic {
                            block_id: Some(item.block_id.clone()),
                            severity: DiagnosticSeverity::Error,
                            message: format!("Failed to write converted inline SVG PDF: {err}"),
                            tex_line: None,
                            hint: None,
                        });
                    }
                }
                Err(err) => {
                    diagnostics.push(Diagnostic {
                        block_id: Some(item.block_id.clone()),
                        severity: DiagnosticSeverity::Error,
                        message: err,
                        tex_line: None,
                        hint: Some("Check that the inline SVG markup is valid XML with width/height or viewBox.".to_string()),
                    });
                }
            }
            continue;
        }

        let src_path = match resolve_worksheet_asset(&doc.id, &item.source) {
            Ok(p) => p,
            Err(err) => {
                diagnostics.push(Diagnostic {
                    block_id: Some(item.block_id.clone()),
                    severity: DiagnosticSeverity::Error,
                    message: err.to_string(),
                    tex_line: None,
                    hint: Some("Upload the image into the worksheet asset folder.".to_string()),
                });
                continue;
            }
        };

        if !src_path.is_file() {
            diagnostics.push(Diagnostic {
                block_id: Some(item.block_id.clone()),
                severity: DiagnosticSeverity::Error,
                message: format!(
                    "Diagram asset '{}' was not found in the worksheet asset folder.",
                    item.source
                ),
                tex_line: None,
                hint: Some(format!(
                    "Re-upload the image or place it in '{}'.",
                    src_path.parent().unwrap_or(Path::new(".")).display()
                )),
            });
            continue;
        }

        let is_svg_file = item.kind == DiagramKind::Svg
            || item.source.trim().to_ascii_lowercase().ends_with(".svg");

        if is_svg_file {
            match std::fs::read(&src_path)
                .map_err(|e| format!("Failed to read SVG asset '{}': {e}", item.source))
                .and_then(|bytes| convert_svg_bytes_to_pdf(&bytes))
            {
                Ok(pdf_bytes) => {
                    if let Err(err) = std::fs::write(&dest_path, pdf_bytes) {
                        diagnostics.push(Diagnostic {
                            block_id: Some(item.block_id.clone()),
                            severity: DiagnosticSeverity::Error,
                            message: format!(
                                "Failed to stage converted PDF for '{}': {err}",
                                item.source
                            ),
                            tex_line: None,
                            hint: None,
                        });
                    }
                }
                Err(err) => {
                    diagnostics.push(Diagnostic {
                        block_id: Some(item.block_id.clone()),
                        severity: DiagnosticSeverity::Error,
                        message: err,
                        tex_line: None,
                        hint: Some("Ensure the uploaded SVG file is valid.".to_string()),
                    });
                }
            }
        } else if let Err(err) = std::fs::copy(&src_path, &dest_path) {
            diagnostics.push(Diagnostic {
                block_id: Some(item.block_id.clone()),
                severity: DiagnosticSeverity::Error,
                message: format!("Failed to stage image asset '{}': {err}", item.source),
                tex_line: None,
                hint: None,
            });
        }
    }

    diagnostics
}
