use std::collections::HashMap;

use dmw_core::schema::{
    Alignment, AnswerBlock, Block, CalloutKind, DiagramKind, DiagramPlacement, Difficulty,
    EmbeddedDiagram, ExportMode, LayoutPreset, WorksheetDocument, WorkspaceConfig, WorkspaceKind,
};

use super::answers::render_answer_block;
use crate::escape::{escape_latex_math_aware, sanitize_field_name};

pub(super) fn render_blocks(
    doc: &WorksheetDocument,
    mode: ExportMode,
    is_student_mode: bool,
    enable_forms: bool,
) -> (String, String) {
    // Map question_id -> question number (1-based) and linked AnswerBlocks
    let mut question_numbers: HashMap<&str, usize> = HashMap::new();
    let mut q_counter = 0usize;
    for b in &doc.blocks {
        if let Block::Question(q) = b {
            q_counter += 1;
            question_numbers.insert(q.id.as_str(), q_counter);
        }
    }

    let mut answers_by_qid: HashMap<&str, Vec<&AnswerBlock>> = HashMap::new();
    let mut standalone_answers: Vec<&AnswerBlock> = Vec::new();
    for b in &doc.blocks {
        if let Block::Answer(a) = b {
            if let Some(qid) = &a.question_id {
                answers_by_qid.entry(qid.as_str()).or_default().push(a);
            } else {
                standalone_answers.push(a);
            }
        }
    }

    let mut body_latex = String::new();
    let appendix_latex = String::new();

    let preset = doc.layout.preset;
    let is_compact_drill = preset == LayoutPreset::CompactDrill;
    let is_exam_sheet = preset == LayoutPreset::ExamSheet;

    let parts_on_new_line = match mode {
        ExportMode::AnswerKeyInline => doc.layout.answer_parts_new_line_educator,
        ExportMode::AnswerKeyAppendix => doc.layout.answer_parts_new_line_answers,
        ExportMode::Student => false,
    };

    if mode == ExportMode::AnswerKeyAppendix {
        body_latex.push_str("\\section*{Answers}\n");
        let mut rendered_any = false;
        for block in &doc.blocks {
            if let Block::Answer(a) = block {
                let qnum = a
                    .question_id
                    .as_deref()
                    .and_then(|qid| question_numbers.get(qid).copied());
                body_latex.push_str(&render_answer_block(a, qnum, parts_on_new_line));
                rendered_any = true;
            }
        }
        if !rendered_any {
            body_latex.push_str(
                "{\\small\\color{dmwMuted}\\textit{No answers have been added to this worksheet yet.}}\n",
            );
        }
        let _ = standalone_answers;
        return (body_latex, appendix_latex);
    }

    for (idx, block) in doc.blocks.iter().enumerate() {
        match block {
            Block::Section(s) => {
                if is_student_mode && is_answer_only_section(&doc.blocks, idx) {
                    continue;
                }
                if mode == ExportMode::AnswerKeyInline
                    && is_linked_answers_only_section(&doc.blocks, idx)
                {
                    continue;
                }
                body_latex.push_str(&format!("\n% @dmw:block_start id={} type=section\n", s.id));
                if s.page_break_before {
                    body_latex.push_str("\\clearpage\n");
                }
                body_latex.push_str("\\needspace{4\\baselineskip}\n");
                body_latex.push_str(&format!("\\dmwblockmarker{{START}}{{{}}}\n", s.id));
                let mut sec_content = format!(
                    "\\section*{{{}}}\n",
                    escape_latex_math_aware(&s.title)
                );
                if let Some(desc) = &s.description {
                    if !desc.trim().is_empty() {
                        sec_content.push_str(&format!(
                            "{{\\small\\color{{dmwMuted}}{}}}\\\\\n",
                            escape_latex_math_aware(desc)
                        ));
                    }
                }
                body_latex.push_str(&wrap_with_embedded_diagrams(&sec_content, &s.diagrams));
                body_latex.push_str(&format!("\\dmwblockmarker{{END}}{{{}}}\n", s.id));
                body_latex.push_str(&format!("% @dmw:block_end id={}\n", s.id));
            }
            Block::Definition(d) => {
                body_latex.push_str(&format!(
                    "\n% @dmw:block_start id={} type=definition\n",
                    d.id
                ));
                if d.page_break_before {
                    body_latex.push_str("\\clearpage\n");
                }
                body_latex.push_str(&format!("\\dmwblockmarker{{START}}{{{}}}\n", d.id));
                body_latex.push_str(&format!(
                    "\\begin{{dmwdefbox}}{{Definition: {}}}\n",
                    escape_latex_math_aware(&d.term)
                ));
                let mut def_content = format!("{}\n", escape_latex_math_aware(&d.statement));
                if let Some(int) = &d.intuition {
                    if !int.trim().is_empty() {
                        def_content.push_str(&format!(
                            "\n\\vspace{{4pt}}{{\\small\\color{{dmwMuted}}\\textbf{{Intuition:}} {}}}\n",
                            escape_latex_math_aware(int)
                        ));
                    }
                }
                if !d.notation.is_empty() {
                    def_content.push_str(
                        "\n\\vspace{4pt}\\begin{itemize}[leftmargin=1.4em,itemsep=1pt,topsep=2pt]\n",
                    );
                    for item in &d.notation {
                        def_content.push_str(&format!(
                            "  \\item {}: {}\n",
                            escape_latex_math_aware(&item.symbol),
                            escape_latex_math_aware(&item.meaning)
                        ));
                    }
                    def_content.push_str("\\end{itemize}\n");
                }
                body_latex.push_str(&wrap_with_embedded_diagrams(&def_content, &d.diagrams));
                body_latex.push_str("\\end{dmwdefbox}\n");
                body_latex.push_str(&format!("\\dmwblockmarker{{END}}{{{}}}\n", d.id));
                body_latex.push_str(&format!("% @dmw:block_end id={}\n", d.id));
            }
            Block::Explanation(e) => {
                body_latex.push_str(&format!(
                    "\n% @dmw:block_start id={} type=explanation\n",
                    e.id
                ));
                if e.page_break_before {
                    body_latex.push_str("\\clearpage\n");
                }
                body_latex.push_str("\\needspace{4\\baselineskip}\n");
                body_latex.push_str(&format!("\\dmwblockmarker{{START}}{{{}}}\n", e.id));
                body_latex.push_str(&format!(
                    "\\subsection*{{{}}}\n",
                    escape_latex_math_aware(&e.title)
                ));
                let mut exp_content = format!("{}\n", escape_latex_math_aware(&e.body));
                if !e.steps.is_empty() {
                    exp_content
                        .push_str("\\begin{enumerate}[leftmargin=1.8em,itemsep=3pt,topsep=4pt]\n");
                    for step in &e.steps {
                        exp_content
                            .push_str(&format!("  \\item {}\n", escape_latex_math_aware(step)));
                    }
                    exp_content.push_str("\\end{enumerate}\n");
                }
                if let Some(c) = &e.callout {
                    let label = match c.kind {
                        CalloutKind::Tip => "Key Takeaway",
                        CalloutKind::Pitfall => "Common Pitfall",
                    };
                    exp_content.push_str(&format!(
                        "\\begin{{dmwcalloutbox}}{{{}}}\n{}\n\\end{{dmwcalloutbox}}\n",
                        label,
                        escape_latex_math_aware(&c.text)
                    ));
                }
                body_latex.push_str(&wrap_with_embedded_diagrams(&exp_content, &e.diagrams));
                body_latex.push_str(&format!("\\dmwblockmarker{{END}}{{{}}}\n", e.id));
                body_latex.push_str(&format!("% @dmw:block_end id={}\n", e.id));
            }
            Block::Question(q) => {
                let qnum = question_numbers.get(q.id.as_str()).copied().unwrap_or(1);
                let field_prefix = sanitize_field_name(&q.id);
                let use_form = enable_forms && q.fillable;

                body_latex.push_str(&format!("\n% @dmw:block_start id={} type=question\n", q.id));
                if q.page_break_before {
                    body_latex.push_str("\\clearpage\n");
                }
                let q_needspace = if is_exam_sheet {
                    "8\\baselineskip"
                } else if is_compact_drill {
                    "4\\baselineskip"
                } else {
                    "5\\baselineskip"
                };
                let q_vspace = if is_compact_drill {
                    "2pt"
                } else if is_exam_sheet {
                    "8pt"
                } else {
                    "6pt"
                };
                body_latex.push_str(&format!("\\needspace{{{q_needspace}}}\n"));
                body_latex.push_str(&format!("\\dmwblockmarker{{START}}{{{}}}\n", q.id));
                body_latex.push_str(&format!("\\vspace{{{q_vspace}}}\n"));

                let mut badges = Vec::new();
                if let Some(diff) = q.difficulty {
                    let dlabel = match diff {
                        Difficulty::Foundational => "Foundational",
                        Difficulty::Standard => "Standard",
                        Difficulty::Challenge => "Challenge",
                    };
                    badges.push(dlabel.to_string());
                }
                if !is_exam_sheet {
                    if let Some(pts) = q.points {
                        badges.push(format!("{pts} pts"));
                    }
                }
                let badge_tex = if is_exam_sheet {
                    match (badges.is_empty(), q.points) {
                        (_, Some(pts)) => format!(
                            " \\hfill\\fbox{{\\scriptsize\\;\\underline{{\\hspace{{0.55cm}}}}\\;/\\;{pts} marks\\;}}"
                        ),
                        (false, None) => format!(
                            " \\hfill{{\\footnotesize\\color{{dmwMuted}}[{}]}}",
                            badges.join(" $\\cdot$ ")
                        ),
                        (true, None) => String::new(),
                    }
                } else if badges.is_empty() {
                    String::new()
                } else {
                    format!(
                        " \\hfill{{\\footnotesize\\color{{dmwMuted}}[{}]}}",
                        badges.join(" $\\cdot$ ")
                    )
                };

                let mut q_prompt_tex = format!(
                    "\\noindent\\textbf{{{qnum}.}} {}{}\n",
                    escape_latex_math_aware(&q.prompt),
                    badge_tex
                );

                if !q.parts.is_empty() {
                    q_prompt_tex.push_str(
                        "\\begin{enumerate}[label=(\\alph*),leftmargin=2em,itemsep=6pt,topsep=4pt]\n",
                    );
                    for (idx, part) in q.parts.iter().enumerate() {
                        q_prompt_tex.push_str(&format!(
                            "  \\item {}\n",
                            escape_latex_math_aware(&part.prompt)
                        ));
                        if is_student_mode {
                            if let Some(ws) = &part.workspace {
                                let part_field = format!("{field_prefix}_p{idx}");
                                q_prompt_tex.push_str(&render_workspace(ws, &part_field, use_form));
                            }
                        }
                    }
                    q_prompt_tex.push_str("\\end{enumerate}\n");
                }

                body_latex.push_str(&wrap_with_embedded_diagrams(&q_prompt_tex, &q.diagrams));

                if q.parts.is_empty() && is_student_mode {
                    let default_ws = WorkspaceConfig::default();
                    let ws = q.workspace.as_ref().unwrap_or(&default_ws);
                    body_latex.push_str(&render_workspace(
                        ws,
                        &format!("{field_prefix}_work"),
                        use_form,
                    ));
                }

                body_latex.push_str(&format!("\\dmwblockmarker{{END}}{{{}}}\n", q.id));
                body_latex.push_str(&format!("% @dmw:block_end id={}\n", q.id));

                // Render linked answers inline when in AnswerKeyInline mode
                if mode == ExportMode::AnswerKeyInline {
                    if let Some(ans_list) = answers_by_qid.get(q.id.as_str()) {
                        for ans in ans_list {
                            body_latex.push_str(&render_answer_block(
                                ans,
                                Some(qnum),
                                parts_on_new_line,
                            ));
                        }
                    }
                }
            }
            Block::Answer(a) => match mode {
                ExportMode::Student => {
                    // Omitted in Student Mode
                }
                ExportMode::AnswerKeyInline => {
                    // Linked answers are already rendered under their QuestionBlock;
                    // render unlinked answers in-place.
                    if a.question_id.is_none() {
                        body_latex.push_str(&render_answer_block(a, None, parts_on_new_line));
                    }
                }
                ExportMode::AnswerKeyAppendix => {
                    // Handled by the answers-only early return above.
                }
            },
            Block::Diagram(dg) => {
                body_latex.push_str(&format!("\n% @dmw:block_start id={} type=diagram\n", dg.id));
                if dg.page_break_before {
                    body_latex.push_str("\\clearpage\n");
                }
                body_latex.push_str(&format!("\\dmwblockmarker{{START}}{{{}}}\n", dg.id));
                let align_begin = match dg.alignment {
                    Alignment::Center => "\\begin{center}",
                    Alignment::Left => "\\begin{flushleft}",
                    Alignment::Right => "\\begin{flushright}",
                };
                let align_end = match dg.alignment {
                    Alignment::Center => "\\end{center}",
                    Alignment::Left => "\\end{flushleft}",
                    Alignment::Right => "\\end{flushright}",
                };
                body_latex.push_str(align_begin);
                body_latex.push('\n');
                match dg.kind {
                    DiagramKind::Tikz => {
                        body_latex.push_str(&dg.source);
                        body_latex.push('\n');
                    }
                    DiagramKind::Image | DiagramKind::Svg => {
                        let staged = crate::assets::diagram_staged_filename(dg.kind, &dg.source)
                            .unwrap_or_else(|| dg.source.clone());
                        body_latex.push_str(&format!(
                            "\\includegraphics[width={:.2}\\linewidth]{{{}}}\n",
                            dg.width_fraction, staged
                        ));
                    }
                }
                if let Some(cap) = &dg.caption {
                    if !cap.trim().is_empty() {
                        body_latex.push_str(&format!(
                            "\\\\[3pt]{{\\small\\color{{dmwMuted}}\\textit{{{}}}}}\n",
                            escape_latex_math_aware(cap)
                        ));
                    }
                }
                body_latex.push_str(align_end);
                body_latex.push('\n');
                body_latex.push_str(&format!("\\dmwblockmarker{{END}}{{{}}}\n", dg.id));
                body_latex.push_str(&format!("% @dmw:block_end id={}\n", dg.id));
            }
        }
    }

    // Keep unused warning quiet if standalone_answers wasn't needed separately
    let _ = standalone_answers;

    (body_latex, appendix_latex)
}

/// Returns `true` if the section at `section_idx` is followed exclusively by
/// `Block::Answer` blocks (at least one) before the next `Block::Section` or
/// end of document. Such sections are omitted in Student mode so no dangling
/// "Answer Key" heading leaks into the student handout.
fn is_answer_only_section(blocks: &[Block], section_idx: usize) -> bool {
    let mut saw_answer = false;
    for block in &blocks[section_idx + 1..] {
        match block {
            Block::Section(_) => break,
            Block::Answer(_) => saw_answer = true,
            _ => return false,
        }
    }
    saw_answer
}

/// Returns `true` if the section at `section_idx` is followed exclusively by
/// linked `Block::Answer` blocks (at least one) before the next `Block::Section`
/// or end of document. In `AnswerKeyInline` mode, linked answers are already
/// rendered inline beneath their questions, so keeping such a section would
/// leave an empty trailing "Answer Key" heading.
fn is_linked_answers_only_section(blocks: &[Block], section_idx: usize) -> bool {
    let mut saw_linked_answer = false;
    for block in &blocks[section_idx + 1..] {
        match block {
            Block::Section(_) => break,
            Block::Answer(a) if a.question_id.is_some() => saw_linked_answer = true,
            _ => return false,
        }
    }
    saw_linked_answer
}

fn render_workspace(ws: &WorkspaceConfig, field_name: &str, enable_forms: bool) -> String {
    let height_mm = ws.height_mm.unwrap_or(32).clamp(10, 140);
    match ws.kind {
        WorkspaceKind::None => "\n\\vspace{4pt}\n".to_string(),
        WorkspaceKind::ShortAnswer => {
            if enable_forms {
                format!(
                    "\n\\vspace{{4pt}}\\noindent{{\\small\\color{{dmwMuted}}Answer:}} \\underline{{\\TextField[name={field_name},width=0.68\\linewidth,height=0.55cm,borderwidth=0,charsize=10pt]{{}}}}\n\\vspace{{4pt}}\n"
                )
            } else {
                "\n\\vspace{4pt}\\noindent{\\small\\color{dmwMuted}Answer:} \\rule{0.68\\linewidth}{0.5pt}\n\\vspace{4pt}\n".to_string()
            }
        }
        WorkspaceKind::Blank => {
            if enable_forms {
                format!(
                    "\n\\vspace{{4pt}}\n\\begin{{tcolorbox}}[colback=white,colframe=dmwRule,boxrule=0.4pt,arc=2pt,left=4pt,right=4pt,top=3pt,bottom=3pt]\n\\TextField[name={field_name},multiline=true,width=\\linewidth,height={height_mm}mm,borderwidth=0,charsize=10pt]{{}}\n\\end{{tcolorbox}}\n"
                )
            } else {
                format!(
                    "\n\\vspace{{4pt}}\n\\begin{{tcolorbox}}[colback=white,colframe=dmwRule,boxrule=0.4pt,arc=2pt,height={height_mm}mm]\n\\end{{tcolorbox}}\n"
                )
            }
        }
        WorkspaceKind::Lined => {
            let line_count = ws
                .lines
                .unwrap_or_else(|| ((height_mm / 8).clamp(2, 16)) as u8);
            let total_mm = (line_count as u16) * 8;
            if enable_forms {
                format!(
                    "\n\\vspace{{4pt}}\n\\noindent\\begin{{tikzpicture}}[baseline=(box.north)]\n  \\draw[dmwRule,line width=0.35pt] \\foreach \\i in {{1,...,{line_count}}} {{ (0,-\\i*0.8cm) -- (\\linewidth,-\\i*0.8cm) }};\n  \\node[anchor=north west,inner sep=0pt] (box) at (0,0) {{\\TextField[name={field_name},multiline=true,width=\\linewidth,height={total_mm}mm,borderwidth=0,charsize=10pt]{{}}}};\n\\end{{tikzpicture}}\n\\vspace{{4pt}}\n"
                )
            } else {
                format!(
                    "\n\\vspace{{4pt}}\n\\noindent\\begin{{tikzpicture}}\n  \\draw[dmwRule,line width=0.35pt] \\foreach \\i in {{1,...,{line_count}}} {{ (0,-\\i*0.8cm) -- (\\linewidth,-\\i*0.8cm) }};\n\\end{{tikzpicture}}\n\\vspace{{4pt}}\n"
                )
            }
        }
        WorkspaceKind::Grid => {
            let mut s = format!(
                "\n\\vspace{{4pt}}\n\\noindent\\begin{{tikzpicture}}\n  \\draw[step=5mm,dmwRule,very thin] (0,0) grid (\\linewidth,{height_mm}mm);\n  \\draw[dmwRule,line width=0.5pt] (0,0) rectangle (\\linewidth,{height_mm}mm);\n\\end{{tikzpicture}}\n"
            );
            if enable_forms {
                s.push_str(&format!(
                    "\\vspace{{2pt}}\\noindent{{\\small\\color{{dmwMuted}}Final Answer:}} \\underline{{\\TextField[name={field_name}_ans,width=0.62\\linewidth,height=0.52cm,borderwidth=0,charsize=10pt]{{}}}}\n"
                ));
            }
            s.push_str("\\vspace{4pt}\n");
            s
        }
    }
}

fn render_single_embedded_diagram(d: &EmbeddedDiagram, in_minipage: bool) -> String {
    let mut out = String::new();
    match d.kind {
        DiagramKind::Tikz => {
            if in_minipage {
                out.push_str("\\begin{center}\n");
                out.push_str(&d.source);
                out.push_str("\n\\end{center}\n");
            } else {
                out.push_str("\\begin{center}\n");
                out.push_str(&d.source);
                out.push('\n');
            }
        }
        DiagramKind::Image | DiagramKind::Svg => {
            let staged = crate::assets::diagram_staged_filename(d.kind, &d.source)
                .unwrap_or_else(|| d.source.clone());
            if in_minipage {
                out.push_str("\\centering\n");
                out.push_str(&format!(
                    "\\includegraphics[width=\\linewidth]{{{staged}}}\n"
                ));
            } else {
                out.push_str("\\begin{center}\n");
                out.push_str(&format!(
                    "\\includegraphics[width={:.2}\\linewidth]{{{staged}}}\n",
                    d.width_fraction.clamp(0.2, 1.0)
                ));
            }
        }
    }
    if let Some(cap) = &d.caption {
        if !cap.trim().is_empty() {
            out.push_str(&format!(
                "\\\\[2pt]{{\\small\\color{{dmwMuted}}\\textit{{{}}}}}\n",
                escape_latex_math_aware(cap)
            ));
        }
    }
    if !in_minipage {
        out.push_str("\\end{center}\n");
    }
    out
}

pub(super) fn wrap_with_embedded_diagrams(
    content_latex: &str,
    diagrams: &[EmbeddedDiagram],
) -> String {
    if diagrams.is_empty() {
        return content_latex.to_string();
    }

    let above: Vec<&EmbeddedDiagram> = diagrams
        .iter()
        .filter(|d| d.placement == DiagramPlacement::Above)
        .collect();
    let beside: Vec<&EmbeddedDiagram> = diagrams
        .iter()
        .filter(|d| d.placement == DiagramPlacement::Beside)
        .collect();
    let below: Vec<&EmbeddedDiagram> = diagrams
        .iter()
        .filter(|d| d.placement == DiagramPlacement::Below)
        .collect();

    let mut out = String::new();
    for d in &above {
        out.push_str(&render_single_embedded_diagram(d, false));
    }

    if beside.is_empty() {
        out.push_str(content_latex);
    } else {
        let diag_frac = beside
            .iter()
            .map(|d| d.width_fraction)
            .fold(0.35f32, f32::max)
            .clamp(0.22, 0.52);
        let text_frac = (0.96 - diag_frac).clamp(0.42, 0.74);

        out.push_str(&format!(
            "\\noindent\\begin{{minipage}}[t]{{{text_frac:.2}\\linewidth}}\n"
        ));
        out.push_str(content_latex);
        out.push_str("\\end{minipage}\\hfill\n");
        out.push_str(&format!(
            "\\begin{{minipage}}[t]{{{diag_frac:.2}\\linewidth}}\n\\vspace{{0pt}}\n"
        ));
        for (i, d) in beside.iter().enumerate() {
            if i > 0 {
                out.push_str("\\vspace{6pt}\n");
            }
            out.push_str(&render_single_embedded_diagram(d, true));
        }
        out.push_str("\\end{minipage}\\par\\vspace{4pt}\n");
    }

    for d in &below {
        out.push_str(&render_single_embedded_diagram(d, false));
    }

    out
}
