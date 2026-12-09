use dmw_core::settings::{AppSettings, EnginePreference};

use super::cache::clear_build_cache_in;
use super::*;

#[test]
fn maps_tex_error_line_to_exact_block_id() {
    let tex = "\
\\documentclass{article}
\\begin{document}
% @dmw:block_start id=q_03 type=question
Solve $\\frca{1}{2}$.
% @dmw:block_end id=q_03
\\end{document}
";
    let log = "\
! Undefined control sequence.
l.4 Solve $\\frca
                {1}{2}$.
";
    let diags = parse_tex_log_to_diagnostics(log, tex);
    assert_eq!(diags.len(), 1);
    assert_eq!(diags[0].block_id.as_deref(), Some("q_03"));
    assert_eq!(diags[0].tex_line, Some(4));
    assert!(diags[0].message.contains("Undefined control sequence"));
}

#[test]
fn e2e_compiles_fillable_student_pdf_and_static_answer_key_when_tectonic_available() {
    if discover_tex_engine().is_none() {
        // Skip live compilation test on CI runners without Tectonic installed
        return;
    }
    use dmw_core::schema::{
        AnswerBlock, Block, DefinitionBlock, DiagramBlock, DiagramKind, Difficulty, QuestionBlock,
        WorksheetMetadata, WorkspaceConfig, WorkspaceKind,
    };

    let doc = WorksheetDocument::new(
        WorksheetMetadata {
            title: "Integration by Parts — Daily Mastery".to_string(),
            subtitle: Some("Calculus II".to_string()),
            subject: "Mathematics".to_string(),
            tags: vec!["calculus".to_string()],
            author: None,
            date: Some("2026-12-07".to_string()),
            show_student_header: true,
            duration: Some("20 min".to_string()),
            instructions: Some("Show all intermediate steps cleanly.".to_string()),
            header_left: None,
            header_center: None,
            header_right: None,
            footer_left: None,
            footer_center: None,
            footer_right: None,
        },
        None,
        vec![
            Block::Definition(DefinitionBlock {
                id: "def_ibp".to_string(),
                term: "Integration by Parts".to_string(),
                statement: "$\\int u\\,dv = uv - \\int v\\,du$".to_string(),
                intuition: Some("Derived from the product rule for derivatives.".to_string()),
                notation: vec![],
                page_break_before: false,
                diagrams: vec![],
            }),
            Block::Question(QuestionBlock {
                id: "q_01".to_string(),
                prompt: "Evaluate $\\int x e^x\\,dx$.".to_string(),
                parts: vec![],
                difficulty: Some(Difficulty::Standard),
                points: Some(4),
                workspace: Some(WorkspaceConfig {
                    kind: WorkspaceKind::Blank,
                    height_mm: Some(30),
                    lines: None,
                }),
                fillable: true,
                page_break_before: false,
                diagrams: vec![],
            }),
            Block::Question(QuestionBlock {
                id: "q_02".to_string(),
                prompt: "State the derivative of $\\ln(x)$.".to_string(),
                parts: vec![],
                difficulty: Some(Difficulty::Foundational),
                points: Some(2),
                workspace: Some(WorkspaceConfig {
                    kind: WorkspaceKind::ShortAnswer,
                    height_mm: None,
                    lines: None,
                }),
                fillable: true,
                page_break_before: false,
                diagrams: vec![],
            }),
            Block::Diagram(DiagramBlock {
                id: "diag_01".to_string(),
                kind: DiagramKind::Tikz,
                source: "\\begin{tikzpicture}\n\\draw[->] (-0.5,0) -- (3,0) node[right] {$x$};\n\\draw[->] (0,-0.5) -- (0,2.5) node[above] {$y$};\n\\draw[thick] (0,0) parabola (2,2);\n\\end{tikzpicture}".to_string(),
                caption: Some("Sample parabola sketch.".to_string()),
                alt_text: None,
                width_fraction: 0.6,
                alignment: dmw_core::schema::Alignment::Center,
                page_break_before: false,
            }),
            Block::Answer(AnswerBlock {
                id: "a_01".to_string(),
                question_id: Some("q_01".to_string()),
                final_answer: "$(x - 1)e^x + C$".to_string(),
                steps: vec!["Let $u = x$, $dv = e^x\\,dx$.".to_string()],
                notes: None,
                page_break_before: false,
                diagrams: vec![],
            }),
        ],
    );

    let student = compile_worksheet(&doc, ExportMode::Student, Some(true));
    assert!(student.ok, "Student PDF failed: {:?}", student.diagnostics);
    assert!(student.page_count.unwrap_or(0) >= 1);
    // Header (3 fields) + q_01_work + q_02_work = 5 interactive AcroForm fields
    assert!(
        student.acroform_field_count >= 5,
        "Expected >= 5 AcroForm fields, got {}",
        student.acroform_field_count
    );

    let answer_key = compile_worksheet(&doc, ExportMode::AnswerKeyInline, Some(true));
    assert!(
        answer_key.ok,
        "Answer Key PDF failed: {:?}",
        answer_key.diagnostics
    );
    assert_eq!(
        answer_key.acroform_field_count, 0,
        "Answer Key PDF must not contain fillable form fields"
    );

    // Verify pure-Rust PDF->PNG preview rendering and layout telemetry
    let student_pdf = std::path::Path::new(student.pdf_path.as_deref().unwrap());
    let rendered = crate::preview::render_pdf_preview(student_pdf, None, Some(120))
        .expect("hayro PDF preview rendering failed");
    assert_eq!(rendered.total_pages, student.page_count.unwrap_or(0));
    assert!(!rendered.pages.is_empty());
    let first = &rendered.pages[0];
    assert!(first.png_bytes.starts_with(b"\x89PNG\r\n\x1a\n"));
    assert!(first.metrics.width_px > 100 && first.metrics.height_px > 100);
    assert!(
        first.metrics.ink_coverage_pct > 0.5,
        "Expected visible ink on rendered page, got {}%",
        first.metrics.ink_coverage_pct
    );
    assert!(
        (0.0..=100.0).contains(&first.metrics.bottom_whitespace_pct),
        "Invalid bottom_whitespace_pct: {}",
        first.metrics.bottom_whitespace_pct
    );

    let telemetry = crate::telemetry::load_layout_telemetry_for_compile(&student);
    assert!(
        telemetry
            .block_pages
            .iter()
            .any(|b| b.block_id == "q_01" && b.start_page >= 1),
        "Expected block_pages telemetry for q_01, got: {:?}",
        telemetry.block_pages
    );
    assert!(
        telemetry
            .block_pages
            .iter()
            .any(|b| b.block_id == "diag_01" && b.start_page >= 1),
        "Expected block_pages telemetry for diag_01, got: {:?}",
        telemetry.block_pages
    );
}

#[test]
fn custom_engine_path_infers_engine_from_filename_and_preference() {
    let dir = tempfile::tempdir().expect("tempdir");
    let xelatex_bin = dir.path().join("xelatex.exe");
    let lualatex_bin = dir.path().join("lualatex");
    let generic_bin = dir.path().join("my-tex-bin");
    std::fs::write(&xelatex_bin, b"").expect("write dummy xelatex");
    std::fs::write(&lualatex_bin, b"").expect("write dummy lualatex");
    std::fs::write(&generic_bin, b"").expect("write dummy generic");

    let auto_xe = discover_tex_engine_with_settings(&AppSettings {
        engine_preference: EnginePreference::Auto,
        custom_engine_path: Some(xelatex_bin.to_string_lossy().to_string()),
        ..Default::default()
    });
    assert_eq!(auto_xe, Some((TeXEngine::XeLaTeX, xelatex_bin.clone())));

    let auto_lua = discover_tex_engine_with_settings(&AppSettings {
        engine_preference: EnginePreference::Auto,
        custom_engine_path: Some(lualatex_bin.to_string_lossy().to_string()),
        ..Default::default()
    });
    assert_eq!(auto_lua, Some((TeXEngine::LuaLaTeX, lualatex_bin)));

    let auto_generic = discover_tex_engine_with_settings(&AppSettings {
        engine_preference: EnginePreference::Auto,
        custom_engine_path: Some(generic_bin.to_string_lossy().to_string()),
        ..Default::default()
    });
    assert_eq!(
        auto_generic,
        Some((TeXEngine::Tectonic, generic_bin.clone()))
    );

    let forced_lua = discover_tex_engine_with_settings(&AppSettings {
        engine_preference: EnginePreference::LuaLaTeX,
        custom_engine_path: Some(generic_bin.to_string_lossy().to_string()),
        ..Default::default()
    });
    assert_eq!(forced_lua, Some((TeXEngine::LuaLaTeX, generic_bin)));
}

#[test]
fn clear_build_cache_removes_build_subdirectories_and_counts_them() {
    let dir = tempfile::tempdir().expect("tempdir");
    assert_eq!(clear_build_cache_in(dir.path()).unwrap(), 0);

    let build_a = dir.path().join("hash_aaa");
    let build_b = dir.path().join("hash_bbb");
    std::fs::create_dir_all(&build_a).unwrap();
    std::fs::create_dir_all(&build_b).unwrap();
    std::fs::write(build_a.join("worksheet.pdf"), b"%PDF").unwrap();
    std::fs::write(dir.path().join("keep.txt"), b"note").unwrap();

    let cleared = clear_build_cache_in(dir.path()).unwrap();
    assert_eq!(cleared, 2);
    assert!(!build_a.exists());
    assert!(!build_b.exists());
    assert!(dir.path().join("keep.txt").is_file());
}
