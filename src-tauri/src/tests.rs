use std::io::{Cursor, Read as _};

use dmw_core::schema::{ExportMode, WorksheetDocument, WorksheetMetadata};

use crate::commands::worksheets::starter_blocks;
use crate::{build_zip_bundle_bytes, parse_and_prepare_imported_doc};

fn sample_doc() -> WorksheetDocument {
    WorksheetDocument::new(
        WorksheetMetadata {
            title: "Derivative Mastery".to_string(),
            subtitle: None,
            subject: "Calculus".to_string(),
            tags: vec!["calculus".to_string()],
            author: None,
            date: None,
            show_student_header: true,
            duration: Some("20 min".to_string()),
            instructions: None,
            header_left: None,
            header_center: None,
            header_right: None,
            footer_left: None,
            footer_center: None,
            footer_right: None,
        },
        None,
        starter_blocks(),
    )
}

#[test]
fn build_zip_bundle_bytes_contains_tex_json_and_assets() {
    let doc = sample_doc();
    let temp_root = std::env::temp_dir().join(format!("dmw_zip_test_{}", doc.id));
    let doc_assets = temp_root.join(&doc.id);
    std::fs::create_dir_all(&doc_assets).expect("create temp assets dir");
    std::fs::write(doc_assets.join("diagram.svg"), b"<svg></svg>").expect("write dummy asset");

    let bytes = build_zip_bundle_bytes(&doc, ExportMode::Student, true, Some(&temp_root))
        .expect("build zip bundle");

    let _ = std::fs::remove_dir_all(&temp_root);

    let mut archive = zip::ZipArchive::new(Cursor::new(bytes)).expect("open zip archive");

    let mut tex_content = String::new();
    archive
        .by_name("worksheet.tex")
        .expect("worksheet.tex present")
        .read_to_string(&mut tex_content)
        .expect("read worksheet.tex");
    assert!(tex_content.contains("\\documentclass"));
    assert!(tex_content.contains("\\end{document}"));

    let mut json_content = String::new();
    archive
        .by_name("worksheet.dmw.json")
        .expect("worksheet.dmw.json present")
        .read_to_string(&mut json_content)
        .expect("read worksheet.dmw.json");
    let parsed: WorksheetDocument =
        serde_json::from_str(&json_content).expect("valid worksheet json");
    assert_eq!(parsed.id, doc.id);
    assert_eq!(parsed.metadata.title, "Derivative Mastery");

    let mut asset_content = Vec::new();
    archive
        .by_name("assets/diagram.svg")
        .expect("assets/diagram.svg present")
        .read_to_end(&mut asset_content)
        .expect("read asset");
    assert_eq!(asset_content, b"<svg></svg>");
}

#[test]
fn parse_and_prepare_imported_doc_accepts_valid_json() {
    let doc = sample_doc();
    let raw = serde_json::to_string_pretty(&doc).expect("serialize sample doc");

    let imported =
        parse_and_prepare_imported_doc(&raw, |_| false).expect("valid import should succeed");
    assert_eq!(imported.id, doc.id);
    assert_eq!(imported.revision, doc.revision);
    assert_eq!(imported.metadata.title, doc.metadata.title);
    assert_eq!(imported.blocks.len(), doc.blocks.len());
}

#[test]
fn parse_and_prepare_imported_doc_rekeys_on_id_collision() {
    let mut doc = sample_doc();
    doc.revision = 7;
    let original_id = doc.id.clone();
    let raw = serde_json::to_string_pretty(&doc).expect("serialize sample doc");

    let imported = parse_and_prepare_imported_doc(&raw, |id| id == original_id)
        .expect("colliding import should re-key");
    assert_ne!(imported.id, original_id);
    assert!(imported.id.starts_with("ws_"));
    assert_eq!(imported.revision, 1);
    assert_eq!(imported.created_at, imported.updated_at);
    assert_eq!(imported.metadata.title, doc.metadata.title);
    assert_eq!(imported.blocks.len(), doc.blocks.len());
}

#[test]
fn parse_and_prepare_imported_doc_rejects_invalid_json_and_forbidden_latex() {
    let invalid_err = parse_and_prepare_imported_doc("{ not valid json", |_| false)
        .expect_err("invalid json should be rejected");
    assert!(invalid_err.contains("Invalid .dmw.json file"));

    let mut unsafe_doc = sample_doc();
    unsafe_doc.metadata.title = r"Unsafe \write18{rm -rf /}".to_string();
    let unsafe_raw = serde_json::to_string(&unsafe_doc).expect("serialize unsafe doc");
    let validation_err = parse_and_prepare_imported_doc(&unsafe_raw, |_| false)
        .expect_err("forbidden latex primitive should be rejected");
    assert!(validation_err.contains("Imported worksheet failed validation"));
}
