use dmw_core::assets::save_asset_bytes;
use dmw_core::schema::{
    Alignment, AnswerBlock, Block, DiagramBlock, DiagramKind, DiagramPlacement, EmbeddedDiagram,
    ExportMode, QuestionBlock, WorksheetDocument, WorksheetMetadata,
};
use dmw_latex::assets::{
    convert_svg_bytes_to_pdf, diagram_staged_filename, stage_worksheet_assets,
};
use dmw_latex::template::render_worksheet_latex;
use tempfile::tempdir;

fn minimal_svg() -> &'static str {
    r#"<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60" viewBox="0 0 100 60">
  <rect x="5" y="5" width="90" height="50" fill="none" stroke="black" stroke-width="2"/>
  <line x1="5" y1="5" x2="95" y2="55" stroke="blue" stroke-width="2"/>
</svg>"#
}

#[test]
fn converts_svg_to_valid_pdf_bytes() {
    let pdf = convert_svg_bytes_to_pdf(minimal_svg().as_bytes()).expect("svg2pdf should succeed");
    assert!(pdf.starts_with(b"%PDF-"), "expected PDF header");
    assert!(pdf.len() > 100);
}

#[test]
fn stages_svg_as_pdf_and_png_as_png_and_renders_matching_tex() {
    let data_dir = tempdir().unwrap();
    std::env::set_var("DMW_DATA_DIR", data_dir.path());

    let mut doc = WorksheetDocument::new(
        WorksheetMetadata {
            title: "Diagram Test".to_string(),
            subtitle: None,
            subject: "Geometry".to_string(),
            tags: vec![],
            author: None,
            date: None,
            show_student_header: false,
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

    let svg_asset =
        save_asset_bytes(&doc.id, "triangle", "svg", minimal_svg().as_bytes()).unwrap();
    let png_asset =
        save_asset_bytes(&doc.id, "photo", "png", &[137, 80, 78, 71, 13, 10, 26, 10]).unwrap();

    doc.blocks.push(Block::Diagram(DiagramBlock {
        id: "dg_svg".to_string(),
        kind: DiagramKind::Svg,
        source: svg_asset.filename.clone(),
        caption: Some("Vector SVG".to_string()),
        alt_text: None,
        width_fraction: 0.6,
        alignment: Alignment::Center,
        page_break_before: false,
    }));
    doc.blocks.push(Block::Diagram(DiagramBlock {
        id: "dg_png".to_string(),
        kind: DiagramKind::Image,
        source: png_asset.filename.clone(),
        caption: None,
        alt_text: None,
        width_fraction: 0.5,
        alignment: Alignment::Center,
        page_break_before: false,
    }));

    let tex = render_worksheet_latex(&doc, ExportMode::Student, Some(false)).unwrap();
    assert!(tex.contains("\\includegraphics[width=0.60\\linewidth]{triangle.pdf}"));
    assert!(tex.contains("\\includegraphics[width=0.50\\linewidth]{photo.png}"));

    let tmp_build = tempdir().unwrap();
    let diags = stage_worksheet_assets(&doc, tmp_build.path());
    assert!(diags.is_empty(), "unexpected diagnostics: {diags:?}");

    let staged_pdf = tmp_build.path().join("triangle.pdf");
    assert!(staged_pdf.is_file());
    assert!(std::fs::read(&staged_pdf).unwrap().starts_with(b"%PDF-"));

    let staged_png = tmp_build.path().join("photo.png");
    assert!(staged_png.is_file());

    // Inline SVG maps to a deterministic .pdf filename
    let inline_name = diagram_staged_filename(DiagramKind::Svg, minimal_svg()).unwrap();
    assert!(inline_name.starts_with("inline_svg_"));
    assert!(inline_name.ends_with(".pdf"));
}

#[test]
fn embedded_diagrams_render_above_beside_below_and_stage_inline_svg() {
    let doc = WorksheetDocument::new(
        WorksheetMetadata {
            title: "Embedded Diagrams".to_string(),
            subtitle: None,
            subject: "Physics".to_string(),
            tags: vec![],
            author: None,
            date: None,
            show_student_header: false,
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
        vec![
            Block::Question(QuestionBlock {
                id: "q_emb".to_string(),
                prompt: "Find the hypotenuse of the right triangle.".to_string(),
                parts: vec![],
                difficulty: None,
                points: Some(4),
                workspace: None,
                fillable: false,
                page_break_before: false,
                diagrams: vec![
                    EmbeddedDiagram {
                        kind: DiagramKind::Svg,
                        source: minimal_svg().to_string(),
                        placement: DiagramPlacement::Beside,
                        width_fraction: 0.35,
                        caption: Some("Right triangle".to_string()),
                        alt_text: None,
                    },
                    EmbeddedDiagram {
                        kind: DiagramKind::Tikz,
                        source: "\\begin{tikzpicture}\\draw (0,0) -- (1,0);\\end{tikzpicture}"
                            .to_string(),
                        placement: DiagramPlacement::Above,
                        width_fraction: 0.5,
                        caption: None,
                        alt_text: None,
                    },
                ],
            }),
            Block::Answer(AnswerBlock {
                id: "a_emb".to_string(),
                question_id: Some("q_emb".to_string()),
                final_answer: "$c = 5$".to_string(),
                steps: vec![],
                notes: None,
                page_break_before: false,
                diagrams: vec![EmbeddedDiagram {
                    kind: DiagramKind::Svg,
                    source: minimal_svg().to_string(),
                    placement: DiagramPlacement::Below,
                    width_fraction: 0.45,
                    caption: Some("Solution sketch".to_string()),
                    alt_text: None,
                }],
            }),
        ],
    );

    let student_tex = render_worksheet_latex(&doc, ExportMode::Student, Some(false)).unwrap();
    assert!(student_tex.contains("\\begin{minipage}[t]{0.61\\linewidth}"));
    assert!(student_tex.contains("\\begin{minipage}[t]{0.35\\linewidth}"));
    assert!(student_tex.contains("inline_svg_"));
    assert!(student_tex.contains("\\begin{tikzpicture}\\draw (0,0) -- (1,0);\\end{tikzpicture}"));

    let answer_tex =
        render_worksheet_latex(&doc, ExportMode::AnswerKeyInline, Some(false)).unwrap();
    assert!(answer_tex.contains("Solution sketch"));

    let tmp_build = tempdir().unwrap();
    let diags = stage_worksheet_assets(&doc, tmp_build.path());
    assert!(diags.is_empty(), "unexpected diagnostics: {diags:?}");
    let expected_name = diagram_staged_filename(DiagramKind::Svg, minimal_svg()).unwrap();
    assert!(tmp_build.path().join(expected_name).is_file());
}
