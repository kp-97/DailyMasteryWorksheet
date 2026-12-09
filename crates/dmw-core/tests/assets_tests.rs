use dmw_core::assets::{
    import_local_asset, is_inline_svg, resolve_worksheet_asset, sanitize_asset_stem,
    save_asset_bytes, validate_relative_asset_path,
};
use dmw_core::schema::DiagramKind;
use tempfile::tempdir;

#[test]
fn sanitize_and_validate_asset_paths() {
    assert_eq!(
        sanitize_asset_stem("My Graph (v2).final"),
        "My_Graph_v2_final"
    );
    assert_eq!(sanitize_asset_stem("   "), "diagram");
    assert!(validate_relative_asset_path("plot.svg").is_ok());
    assert!(validate_relative_asset_path("../secret.png").is_err());
    assert!(validate_relative_asset_path("/etc/passwd").is_err());
    assert!(validate_relative_asset_path("C:\\windows\\win.ini").is_err());
    assert!(is_inline_svg("  <svg viewBox=\"0 0 10 10\"></svg>"));
    assert!(!is_inline_svg("diagram.svg"));
}

#[test]
fn import_local_svg_and_png_into_worksheet_assets_dir() {
    let dir = tempdir().unwrap();
    std::env::set_var("DMW_DATA_DIR", dir.path());

    let src_svg = dir.path().join("sample chart.svg");
    std::fs::write(
        &src_svg,
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="15"/></svg>"#,
    )
    .unwrap();

    let imported = import_local_asset("ws_test_31", &src_svg).unwrap();
    assert_eq!(imported.kind, DiagramKind::Svg);
    assert_eq!(imported.filename, "sample_chart.svg");
    assert_eq!(imported.mime_type, "image/svg+xml");

    let stored = resolve_worksheet_asset("ws_test_31", &imported.filename).unwrap();
    assert!(stored.is_file());

    // Importing a second file with the same name produces a unique filename.
    let imported2 = import_local_asset("ws_test_31", &src_svg).unwrap();
    assert_ne!(imported2.filename, imported.filename);
    assert!(imported2.filename.ends_with(".svg"));

    // Unsupported extension is rejected.
    let bad = dir.path().join("notes.txt");
    std::fs::write(&bad, "hello").unwrap();
    assert!(import_local_asset("ws_test_31", &bad).is_err());

    // Saving raw bytes works for PNG.
    let saved_png = save_asset_bytes("ws_test_31", "sketch", "png", &[137, 80, 78, 71]).unwrap();
    assert_eq!(saved_png.kind, DiagramKind::Image);
    assert_eq!(saved_png.mime_type, "image/png");
    assert!(resolve_worksheet_asset("ws_test_31", &saved_png.filename)
        .unwrap()
        .is_file());
}
