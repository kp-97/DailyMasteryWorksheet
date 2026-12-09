use dmw_core::schema::{
    AnswerBlock, Block, DiagnosticSeverity, QuestionBlock, WorksheetDocument, WorksheetMetadata,
};
use dmw_core::validate::{has_errors, validate_worksheet};

fn sample_doc() -> WorksheetDocument {
    WorksheetDocument::new(
        WorksheetMetadata {
            title: "Calculus Drill".to_string(),
            subtitle: None,
            subject: "Mathematics".to_string(),
            tags: vec!["calculus".to_string()],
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
        vec![
            Block::Question(QuestionBlock {
                id: "q_01".to_string(),
                prompt: "Compute $\\int_0^1 x^2\\,dx$ for a \\$5 prize.".to_string(),
                parts: vec![],
                difficulty: None,
                points: Some(4),
                workspace: None,
                fillable: true,
                page_break_before: false,
                diagrams: vec![],
            }),
            Block::Answer(AnswerBlock {
                id: "a_01".to_string(),
                question_id: Some("q_01".to_string()),
                final_answer: "$\\frac{1}{3}$".to_string(),
                steps: vec![],
                notes: None,
                page_break_before: false,
                diagrams: vec![],
            }),
        ],
    )
}

#[test]
fn valid_document_passes() {
    let diags = validate_worksheet(&sample_doc());
    assert!(!has_errors(&diags), "unexpected errors: {diags:?}");
}

#[test]
fn catches_unbalanced_math() {
    let mut doc = sample_doc();
    if let Block::Question(q) = &mut doc.blocks[0] {
        q.prompt = "Compute $\\int x dx".to_string();
    }
    let diags = validate_worksheet(&doc);
    assert!(has_errors(&diags));
    assert_eq!(diags[0].block_id.as_deref(), Some("q_01"));
}

#[test]
fn catches_forbidden_latex_primitive() {
    let mut doc = sample_doc();
    if let Block::Question(q) = &mut doc.blocks[0] {
        q.prompt = "Hack \\write18{calc}".to_string();
    }
    let diags = validate_worksheet(&doc);
    assert!(has_errors(&diags));
    assert_eq!(diags[0].block_id.as_deref(), Some("q_01"));
}

#[test]
fn catches_broken_answer_reference() {
    let mut doc = sample_doc();
    if let Block::Answer(a) = &mut doc.blocks[1] {
        a.question_id = Some("q_999".to_string());
    }
    let diags = validate_worksheet(&doc);
    assert!(has_errors(&diags));
    assert_eq!(diags[0].block_id.as_deref(), Some("a_01"));
}

#[test]
fn blank_worksheet_emits_warning_not_error() {
    let mut doc = sample_doc();
    doc.metadata.title = String::new();
    doc.metadata.subject = String::new();
    doc.blocks.clear();
    let diags = validate_worksheet(&doc);
    assert!(
        !has_errors(&diags),
        "blank worksheet should not have errors: {diags:?}"
    );
    assert_eq!(diags.len(), 1);
    assert_eq!(diags[0].severity, DiagnosticSeverity::Warning);
}

#[test]
fn catches_unsafe_header_and_footer_fields() {
    let mut doc = sample_doc();
    doc.metadata.header_left = Some("Hack \\write18{calc}".to_string());
    doc.metadata.header_right = Some("Unbalanced $x".to_string());
    doc.metadata.footer_left = Some("Bad \\input{secret}".to_string());
    doc.metadata.footer_right = Some("Broken \\(y".to_string());
    let diags = validate_worksheet(&doc);
    assert!(has_errors(&diags));
    assert_eq!(diags.len(), 4);
}
