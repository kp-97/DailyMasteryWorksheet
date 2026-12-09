use dmw_core::schema::{
    Alignment, AnswerBlock, Block, DefinitionBlock, DiagramBlock, DiagramKind, Difficulty,
    ExplanationBlock, ExportMode, QuestionBlock, SectionBlock, StudentHeaderField,
    WorksheetDocument, WorksheetMetadata, WorkspaceConfig, WorkspaceKind,
};
use dmw_latex::template::render_worksheet_latex;

fn sample_doc() -> WorksheetDocument {
    WorksheetDocument::new(
        WorksheetMetadata {
            title: "Derivatives Mastery".to_string(),
            subtitle: Some("Calculus I".to_string()),
            subject: "Mathematics".to_string(),
            tags: vec!["calculus".to_string()],
            author: None,
            date: Some("2026-12-07".to_string()),
            show_student_header: true,
            duration: Some("20 min".to_string()),
            instructions: Some("Show all steps.".to_string()),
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
                id: "def_1".to_string(),
                term: "Power Rule".to_string(),
                statement: "For any real $n$, $\\frac{d}{dx} x^n = n x^{n-1}$.".to_string(),
                intuition: Some("Bring down the exponent and subtract 1.".to_string()),
                notation: vec![],
                page_break_before: false,
                diagrams: vec![],
            }),
            Block::Question(QuestionBlock {
                id: "q_1".to_string(),
                prompt: "Differentiate $f(x) = 3x^4 - 5x$.".to_string(),
                parts: vec![],
                difficulty: Some(Difficulty::Standard),
                points: Some(3),
                workspace: Some(WorkspaceConfig {
                    kind: WorkspaceKind::Blank,
                    height_mm: Some(30),
                    lines: None,
                }),
                fillable: true,
                page_break_before: false,
                diagrams: vec![],
            }),
            Block::Answer(AnswerBlock {
                id: "a_1".to_string(),
                question_id: Some("q_1".to_string()),
                final_answer: "$f'(x) = 12x^3 - 5$".to_string(),
                steps: vec!["Apply the power rule to each term.".to_string()],
                notes: None,
                page_break_before: false,
                diagrams: vec![],
            }),
        ],
    )
}

#[test]
fn student_mode_emits_fillable_acroform_and_hides_answers() {
    let tex = render_worksheet_latex(&sample_doc(), ExportMode::Student, None).unwrap();
    assert!(tex.contains("\\begin{Form}"));
    assert!(tex.contains("name=student_name"));
    assert!(tex.contains("name=q_1_work"));
    assert!(tex.contains("borderwidth=0"));
    assert!(!tex.contains("12x^3 - 5"));
    assert!(tex.contains("% @dmw:block_start id=q_1 type=question"));
}

#[test]
fn student_mode_omits_answer_only_sections_and_answer_blocks() {
    let mut doc = sample_doc();
    doc.blocks.insert(
        2,
        Block::Section(SectionBlock {
            id: "sec_ans".to_string(),
            title: "Answer Key".to_string(),
            description: Some("Educator solutions".to_string()),
            page_break_before: false,
            diagrams: vec![],
        }),
    );

    let tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(!tex.contains("Answer Key"));
    assert!(!tex.contains("Educator solutions"));
    assert!(!tex.contains("12x^3 - 5"));
    assert!(!tex.contains("% @dmw:block_start id=sec_ans"));
    assert!(tex.contains("Differentiate"));

    // Educator PDF (Inline Answers) should also omit the trailing Answer Key
    // section when all answers inside it are already rendered inline.
    let inline_tex = render_worksheet_latex(&doc, ExportMode::AnswerKeyInline, None).unwrap();
    assert!(!inline_tex.contains("\\section*{Answer Key}"));
    assert!(!inline_tex.contains("% @dmw:block_start id=sec_ans"));
    assert!(inline_tex.contains("12x^3 - 5"));
}

#[test]
fn answer_key_modes_omit_forms_and_include_solutions() {
    let inline = render_worksheet_latex(&sample_doc(), ExportMode::AnswerKeyInline, None).unwrap();
    assert!(!inline.contains("\\begin{Form}"));
    assert!(inline.contains("Educator PDF (Inline Answers)"));
    assert!(inline.contains("Differentiate"));
    assert!(inline.contains("12x^3 - 5"));

    let answers_only =
        render_worksheet_latex(&sample_doc(), ExportMode::AnswerKeyAppendix, None).unwrap();
    assert!(!answers_only.contains("\\begin{Form}"));
    assert!(answers_only.contains("Answers PDF"));
    assert!(answers_only.contains("\\section*{Answers}"));
    assert!(answers_only.contains("12x^3 - 5"));
    assert!(
        !answers_only.contains("Differentiate"),
        "Answers PDF must not include question prompts"
    );
    assert!(
        !answers_only.contains("Power Rule"),
        "Answers PDF must not include definitions"
    );
    assert!(
        !answers_only.contains("Show all steps."),
        "Answers PDF must not include student instructions"
    );
    assert!(
        !answers_only.contains("Duration:"),
        "Answers PDF must omit duration"
    );
    assert!(
        !answers_only.contains(r"\noindent\textcolor{dmwRule}{\rule{\linewidth}{0.6pt}}"),
        "Answers PDF must omit the header dividing line"
    );
    assert!(
        !answers_only.contains("\\clearpage"),
        "Answers PDF should not insert a blank page before answers"
    );
}

#[test]
fn default_header_and_footer_render_expected_fallbacks() {
    let tex = render_worksheet_latex(&sample_doc(), ExportMode::Student, None).unwrap();
    assert!(tex.contains(r"\lhead{\small\color{dmwMuted}Derivatives Mastery}"));
    assert!(tex.contains(r"\chead{\small\color{dmwMuted}}"));
    assert!(tex.contains(r"\rhead{\small\color{dmwMuted}Student Worksheet}"));
    assert!(tex.contains(r"\lfoot{\small\color{dmwMuted}Mathematics}"));
    assert!(tex.contains(r"\cfoot{\small\color{dmwMuted}}"));
    assert!(tex.contains(r"\rfoot{\small\color{dmwMuted}Page \thepage\ of \pageref{LastPage}}"));
}

#[test]
fn footer_page_number_alignment_places_page_numbers_left_center_or_right() {
    let mut doc = sample_doc();

    doc.layout.page_number_alignment = Alignment::Left;
    let left_tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(
        left_tex.contains(r"\lfoot{\small\color{dmwMuted}Page \thepage\ of \pageref{LastPage}}")
    );
    assert!(left_tex.contains(r"\cfoot{\small\color{dmwMuted}}"));
    assert!(left_tex.contains(r"\rfoot{\small\color{dmwMuted}Mathematics}"));

    doc.layout.page_number_alignment = Alignment::Center;
    let center_tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(center_tex.contains(r"\lfoot{\small\color{dmwMuted}Mathematics}"));
    assert!(
        center_tex.contains(r"\cfoot{\small\color{dmwMuted}Page \thepage\ of \pageref{LastPage}}")
    );
    assert!(center_tex.contains(r"\rfoot{\small\color{dmwMuted}}"));

    doc.layout.page_number_alignment = Alignment::Right;
    let right_tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(right_tex.contains(r"\lfoot{\small\color{dmwMuted}Mathematics}"));
    assert!(right_tex.contains(r"\cfoot{\small\color{dmwMuted}}"));
    assert!(
        right_tex.contains(r"\rfoot{\small\color{dmwMuted}Page \thepage\ of \pageref{LastPage}}")
    );
}

#[test]
fn custom_header_and_footer_override_defaults_and_escape_latex() {
    let mut doc = sample_doc();
    doc.metadata.header_left = Some("AP Calc A&B — Unit 2".to_string());
    doc.metadata.header_center = Some("Term 1 · Week 4".to_string());
    doc.metadata.header_right = Some("100% Mastery $f'(x)$".to_string());
    doc.metadata.footer_left = Some("Dept_Math #1".to_string());
    doc.metadata.footer_center = Some("Confidential & Draft".to_string());
    doc.metadata.footer_right = Some("Section 3 & 4".to_string());

    let tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(tex.contains(r"\lhead{\small\color{dmwMuted}AP Calc A\&B — Unit 2}"));
    assert!(tex.contains(r"\chead{\small\color{dmwMuted}Term 1 · Week 4}"));
    assert!(tex.contains(r"\rhead{\small\color{dmwMuted}100\% Mastery $f'(x)$}"));
    assert!(tex.contains(r"\lfoot{\small\color{dmwMuted}Dept\_Math \#1}"));
    assert!(tex.contains(r"\cfoot{\small\color{dmwMuted}Confidential \& Draft}"));
    assert!(tex.contains(r"\rfoot{\small\color{dmwMuted}Section 3 \& 4}"));
    assert!(!tex.contains(r"Page \thepage\ of \pageref{LastPage}"));
}

#[test]
fn blank_worksheet_omits_empty_title_and_header_block() {
    let doc = WorksheetDocument::new(
        WorksheetMetadata {
            title: String::new(),
            subtitle: None,
            subject: String::new(),
            tags: vec![],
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
        vec![],
    );

    let tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(!tex.contains(r"\Large\bfseries"));
    assert!(!tex.contains(r"\begin{flushleft}"));
    assert!(tex.contains(r"\begin{document}"));
    assert!(tex.contains(r"\end{document}"));
}

#[test]
fn page_break_before_emits_clearpage_for_non_section_blocks() {
    let mut doc = sample_doc();
    // Enable page_break_before on Definition, Question, and Answer
    if let Block::Definition(ref mut d) = doc.blocks[0] {
        d.page_break_before = true;
    }
    if let Block::Question(ref mut q) = doc.blocks[1] {
        q.page_break_before = true;
    }
    if let Block::Answer(ref mut a) = doc.blocks[2] {
        a.page_break_before = true;
    }
    doc.blocks.push(Block::Explanation(ExplanationBlock {
        id: "exp_1".to_string(),
        title: "Worked Example".to_string(),
        body: "Step through it.".to_string(),
        steps: vec![],
        callout: None,
        page_break_before: true,
        diagrams: vec![],
    }));
    doc.blocks.push(Block::Diagram(DiagramBlock {
        id: "diag_1".to_string(),
        kind: DiagramKind::Tikz,
        source: "\\begin{tikzpicture}\\draw (0,0) -- (1,1);\\end{tikzpicture}".to_string(),
        caption: None,
        alt_text: None,
        width_fraction: 0.5,
        alignment: Alignment::Center,
        page_break_before: true,
    }));

    // Student mode: Definition, Question, Explanation, Diagram emit \clearpage;
    // Answer is hidden so its block_start and \clearpage are omitted.
    let student_tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(student_tex.contains("% @dmw:block_start id=def_1 type=definition\n\\clearpage\n"));
    assert!(student_tex.contains("% @dmw:block_start id=q_1 type=question\n\\clearpage\n"));
    assert!(student_tex.contains("% @dmw:block_start id=exp_1 type=explanation\n\\clearpage\n"));
    assert!(student_tex.contains("% @dmw:block_start id=diag_1 type=diagram\n\\clearpage\n"));
    assert!(!student_tex.contains("% @dmw:block_start id=a_1 type=answer"));

    // AnswerKeyInline mode: Answer block also emits \clearpage
    let inline_tex = render_worksheet_latex(&doc, ExportMode::AnswerKeyInline, None).unwrap();
    assert!(inline_tex.contains("% @dmw:block_start id=a_1 type=answer\n\\clearpage\n"));

    // AnswerKeyAppendix mode: Answer block emits \clearpage inside appendix
    let appendix_tex = render_worksheet_latex(&doc, ExportMode::AnswerKeyAppendix, None).unwrap();
    assert!(appendix_tex.contains("% @dmw:block_start id=a_1 type=answer\n\\clearpage\n"));
}

#[test]
fn student_header_fields_can_be_toggled_and_customized() {
    let mut doc = sample_doc();
    doc.layout.student_header_fields = vec![
        StudentHeaderField {
            id: "name".to_string(),
            label: "Name".to_string(),
            enabled: true,
        },
        StudentHeaderField {
            id: "date".to_string(),
            label: "Date".to_string(),
            enabled: false,
        },
        StudentHeaderField {
            id: "class".to_string(),
            label: "Class".to_string(),
            enabled: false,
        },
        StudentHeaderField {
            id: "student_id".to_string(),
            label: "Student ID".to_string(),
            enabled: true,
        },
        StudentHeaderField {
            id: "teacher".to_string(),
            label: "Teacher".to_string(),
            enabled: false,
        },
    ];

    let tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(tex.contains(r"\textbf{Name:}"));
    assert!(tex.contains("name=student_name"));
    assert!(!tex.contains(r"\textbf{Date:}"));
    assert!(!tex.contains("name=student_date"));
    assert!(!tex.contains(r"\textbf{Class:}"));
    assert!(!tex.contains("name=student_class"));
    assert!(tex.contains(r"\textbf{Student ID:}"));
    assert!(tex.contains("name=student_student_id"));
    assert!(!tex.contains(r"\textbf{Teacher:}"));

    // Disabling all fields omits the student header tabular block completely
    for f in &mut doc.layout.student_header_fields {
        f.enabled = false;
    }
    let none_tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(!none_tex.contains(r"\begin{tabular}"));
}

#[test]
fn answer_parts_new_line_toggles_independently_for_educator_and_answers_pdfs() {
    let mut doc = sample_doc();
    if let Block::Answer(ref mut a) = doc.blocks[2] {
        a.final_answer = "(a) Pure substance; (b) Mixture; (c) $f(a) + f(b)$".to_string();
    }

    // Default (both false): renders inline on one line
    let default_inline = render_worksheet_latex(&doc, ExportMode::AnswerKeyInline, None).unwrap();
    assert!(default_inline
        .contains(r"\textbf{Final Answer:} (a) Pure substance; (b) Mixture; (c) $f(a) + f(b)$"));
    let default_answers =
        render_worksheet_latex(&doc, ExportMode::AnswerKeyAppendix, None).unwrap();
    assert!(default_answers
        .contains(r"\textbf{Final Answer:} (a) Pure substance; (b) Mixture; (c) $f(a) + f(b)$"));

    // Enable only for Educator PDF
    doc.layout.answer_parts_new_line_educator = true;
    doc.layout.answer_parts_new_line_answers = false;
    let educator_on = render_worksheet_latex(&doc, ExportMode::AnswerKeyInline, None).unwrap();
    assert!(educator_on.contains(
        "\\textbf{Final Answer:}\\\\\n(a) Pure substance\\\\\n(b) Mixture\\\\\n(c) $f(a) + f(b)$\n"
    ));
    let answers_still_off =
        render_worksheet_latex(&doc, ExportMode::AnswerKeyAppendix, None).unwrap();
    assert!(answers_still_off
        .contains(r"\textbf{Final Answer:} (a) Pure substance; (b) Mixture; (c) $f(a) + f(b)$"));

    // Enable only for Answers PDF
    doc.layout.answer_parts_new_line_educator = false;
    doc.layout.answer_parts_new_line_answers = true;
    let educator_off = render_worksheet_latex(&doc, ExportMode::AnswerKeyInline, None).unwrap();
    assert!(educator_off
        .contains(r"\textbf{Final Answer:} (a) Pure substance; (b) Mixture; (c) $f(a) + f(b)$"));
    let answers_on = render_worksheet_latex(&doc, ExportMode::AnswerKeyAppendix, None).unwrap();
    assert!(answers_on.contains(
        "\\textbf{Final Answer:}\\\\\n(a) Pure substance\\\\\n(b) Mixture\\\\\n(c) $f(a) + f(b)$\n"
    ));
}

#[test]
fn page_break_before_omits_clearpage_when_false() {
    let doc = sample_doc();
    let student_tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
    assert!(!student_tex.contains("\\clearpage"));

    let inline_tex = render_worksheet_latex(&doc, ExportMode::AnswerKeyInline, None).unwrap();
    assert!(!inline_tex.contains("\\clearpage"));
}

#[test]
fn layout_presets_render_distinct_compact_drill_and_exam_sheet_latex() {
    use dmw_core::schema::LayoutPreset;

    let mut compact_doc = sample_doc();
    compact_doc.layout.preset = LayoutPreset::CompactDrill;
    let compact_tex = render_worksheet_latex(&compact_doc, ExportMode::Student, None).unwrap();
    assert!(compact_tex.contains("margin=13mm"));
    assert!(compact_tex.contains("\\setlength{\\parskip}{ 3pt }"));
    assert!(compact_tex.contains("\\setlist{itemsep=2pt,topsep=2pt,parsep=0pt}"));
    assert!(compact_tex.contains("\\needspace{4\\baselineskip}"));

    let mut exam_doc = sample_doc();
    exam_doc.layout.preset = LayoutPreset::ExamSheet;
    exam_doc.metadata.instructions = Some("No calculators permitted.".to_string());
    let exam_tex = render_worksheet_latex(&exam_doc, ExportMode::Student, None).unwrap();
    assert!(exam_tex.contains("TOTAL SCORE"));
    assert!(exam_tex.contains("/ \\;3"));
    assert!(exam_tex.contains("3 marks"));
    assert!(exam_tex.contains("\\begin{dmwcalloutbox}{Exam Instructions}"));
    assert!(exam_tex.contains("\\needspace{8\\baselineskip}"));
    assert!(exam_tex.contains("\\clubpenalty=10000"));
}
