use std::collections::HashMap;

use dmw_core::schema::{
    Alignment, AnswerBlock, Block, CalloutKind, DiagramKind, Difficulty, ExportMode, PaperSize,
    WorksheetDocument, WorkspaceConfig, WorkspaceKind,
};
use minijinja::{context, Environment};
use thiserror::Error;

use crate::escape::{escape_latex_math_aware, sanitize_field_name};

#[derive(Debug, Error)]
pub enum TemplateError {
    #[error("Template rendering failed: {0}")]
    Render(#[from] minijinja::Error),
}

const CLEAN_MASTERY_TEMPLATE: &str = r#"\documentclass[{{ font_size_pt }}pt,{{ paper_opt }}]{article}

\usepackage[margin={{ margin_mm }}mm,includeheadfoot]{geometry}
\usepackage{amsmath,amssymb,mathtools}
\usepackage{enumitem}
\usepackage{fancyhdr}
\usepackage{lastpage}
\usepackage{needspace}
\usepackage{xcolor}
\usepackage[most]{tcolorbox}
\usepackage{tikz}
\usepackage{pgfplots}
\pgfplotsset{compat=1.18}
\usepackage{graphicx}
\usepackage[hidelinks]{hyperref}

% Print-appropriate, grayscale-safe palette
\definecolor{dmwInk}{HTML}{1E293B}
\definecolor{dmwMuted}{HTML}{475569}
\definecolor{dmwRule}{HTML}{CBD5E1}
\definecolor{dmwLightBg}{HTML}{F8FAFC}
\definecolor{dmwAccent}{HTML}{ {{ accent_hex }} }
\definecolor{dmwAnswerBg}{HTML}{F1F5F9}
\definecolor{dmwAnswerBorder}{HTML}{334155}

\color{dmwInk}
\setlength{\parindent}{0pt}
\setlength{\parskip}{6pt}

\pagestyle{fancy}
\fancyhf{}
\renewcommand{\headrulewidth}{0.4pt}
\renewcommand{\footrulewidth}{0.4pt}
\lhead{\small\color{dmwMuted}{{ header_left }}}
\chead{\small\color{dmwMuted}{{ header_center }}}
\rhead{\small\color{dmwMuted}{{ header_right }}}
\lfoot{\small\color{dmwMuted}{{ footer_left }}}
\cfoot{\small\color{dmwMuted}{{ footer_center }}}
\rfoot{\small\color{dmwMuted}{{ footer_right }}}

{% raw %}
\newtcolorbox{dmwdefbox}[1]{
  enhanced,
  breakable,
  colback=dmwLightBg,
  colframe=dmwRule,
  borderline west={2.5pt}{0pt}{dmwAccent},
  arc=2pt,
  boxrule=0.4pt,
  left=8pt,right=8pt,top=6pt,bottom=6pt,
  title={\textbf{#1}},
  coltitle=dmwInk,
  attach title to upper={\par\vspace{3pt}},
  fonttitle=\bfseries
}

\newtcolorbox{dmwanswerbox}[1]{
  enhanced,
  breakable,
  colback=dmwAnswerBg,
  colframe=dmwRule,
  borderline west={2pt}{0pt}{dmwAnswerBorder},
  arc=2pt,
  boxrule=0.4pt,
  left=8pt,right=8pt,top=5pt,bottom=5pt,
  title={\textbf{#1}},
  coltitle=dmwInk,
  attach title to upper={\par\vspace{2pt}},
  fonttitle=\small\bfseries
}

\newtcolorbox{dmwcalloutbox}[1]{
  enhanced,
  breakable,
  colback=white,
  colframe=dmwRule,
  borderline west={2pt}{0pt}{dmwMuted},
  arc=2pt,
  boxrule=0.4pt,
  left=8pt,right=8pt,top=4pt,bottom=4pt,
  title={\small\textbf{#1}},
  coltitle=dmwMuted,
  attach title to upper={\par\vspace{2pt}}
}
{% endraw %}

\begin{document}
{% if enable_forms %}
\begin{Form}
{% endif %}

{% if has_header_block %}
% --- Worksheet Header ---
\begin{flushleft}
{% if title %}
{\Large\bfseries {{ title }}}\\[2pt]
{% endif %}
{% if subtitle %}
{\normalsize\color{dmwMuted}{{ subtitle }}}\\[2pt]
{% endif %}
{% if meta_line %}
{\small\color{dmwMuted}{{ meta_line }}}\\
{% endif %}
\end{flushleft}
{% endif %}

{% if show_student_header and is_student_mode %}
\vspace{4pt}
\noindent
\begin{tabular}{@{}l@{\hspace{6pt}}l@{\hspace{16pt}}l@{\hspace{6pt}}l@{\hspace{16pt}}l@{\hspace{6pt}}l@{}}
\textbf{Name:} &
{% if enable_forms %}
\underline{\TextField[name=student_name,width=5.4cm,height=0.48cm,borderwidth=0,charsize=10pt]{}}
{% else %}
\rule{5.4cm}{0.5pt}
{% endif %}
&
\textbf{Date:} &
{% if enable_forms %}
\underline{\TextField[name=student_date,width=2.8cm,height=0.48cm,borderwidth=0,charsize=10pt]{}}
{% else %}
\rule{2.8cm}{0.5pt}
{% endif %}
&
\textbf{Class:} &
{% if enable_forms %}
\underline{\TextField[name=student_class,width=2.6cm,height=0.48cm,borderwidth=0,charsize=10pt]{}}
{% else %}
\rule{2.6cm}{0.5pt}
{% endif %}
\end{tabular}
\vspace{4pt}
{% endif %}

\noindent\textcolor{dmwRule}{\rule{\linewidth}{0.6pt}}

{% if instructions %}
\vspace{4pt}
{\small\textit{\color{dmwMuted}{{ instructions }}}}
\vspace{6pt}
{% endif %}

{{ body_latex }}

{% if appendix_latex %}
\clearpage
\section*{Answer Key}
\noindent\textcolor{dmwRule}{\rule{\linewidth}{0.5pt}}
\vspace{4pt}
{{ appendix_latex }}
{% endif %}

{% if enable_forms %}
\end{Form}
{% endif %}
\end{document}
"#;

/// Renders a canonical `WorksheetDocument` into deterministic, clean,
/// print-ready LaTeX source with `% @dmw:block_start` error-mapping tags.
pub fn render_worksheet_latex(
    doc: &WorksheetDocument,
    mode: ExportMode,
    interactive_forms_override: Option<bool>,
) -> Result<String, TemplateError> {
    let is_student_mode = mode == ExportMode::Student;
    let enable_forms =
        is_student_mode && interactive_forms_override.unwrap_or(doc.layout.interactive_forms);

    let paper_opt = match doc.layout.paper_size {
        PaperSize::A4 => "a4paper",
        PaperSize::Letter => "letterpaper",
    };

    let accent_hex = if doc.layout.print_grayscale_safe {
        "334155"
    } else {
        match doc.layout.accent_color.as_str() {
            "emerald" => "047857",
            "indigo" => "3730A3",
            _ => "1E3A5F",
        }
    };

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
    let mut appendix_latex = String::new();

    for block in &doc.blocks {
        match block {
            Block::Section(s) => {
                body_latex.push_str(&format!("\n% @dmw:block_start id={} type=section\n", s.id));
                if s.page_break_before {
                    body_latex.push_str("\\clearpage\n");
                }
                body_latex.push_str("\\needspace{4\\baselineskip}\n");
                body_latex.push_str(&format!(
                    "\\section*{{{}}}\n",
                    escape_latex_math_aware(&s.title)
                ));
                if let Some(desc) = &s.description {
                    if !desc.trim().is_empty() {
                        body_latex.push_str(&format!(
                            "{{\\small\\color{{dmwMuted}}{}}}\\\\\n",
                            escape_latex_math_aware(desc)
                        ));
                    }
                }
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
                body_latex.push_str(&format!(
                    "\\begin{{dmwdefbox}}{{Definition: {}}}\n",
                    escape_latex_math_aware(&d.term)
                ));
                body_latex.push_str(&escape_latex_math_aware(&d.statement));
                body_latex.push('\n');
                if let Some(int) = &d.intuition {
                    if !int.trim().is_empty() {
                        body_latex.push_str(&format!(
                            "\n\\vspace{{4pt}}{{\\small\\color{{dmwMuted}}\\textbf{{Intuition:}} {}}}\n",
                            escape_latex_math_aware(int)
                        ));
                    }
                }
                if !d.notation.is_empty() {
                    body_latex.push_str("\n\\vspace{4pt}\\begin{itemize}[leftmargin=1.4em,itemsep=1pt,topsep=2pt]\n");
                    for item in &d.notation {
                        body_latex.push_str(&format!(
                            "  \\item {}: {}\n",
                            escape_latex_math_aware(&item.symbol),
                            escape_latex_math_aware(&item.meaning)
                        ));
                    }
                    body_latex.push_str("\\end{itemize}\n");
                }
                body_latex.push_str("\\end{dmwdefbox}\n");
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
                body_latex.push_str(&format!(
                    "\\subsection*{{{}}}\n",
                    escape_latex_math_aware(&e.title)
                ));
                body_latex.push_str(&escape_latex_math_aware(&e.body));
                body_latex.push('\n');
                if !e.steps.is_empty() {
                    body_latex
                        .push_str("\\begin{enumerate}[leftmargin=1.8em,itemsep=3pt,topsep=4pt]\n");
                    for step in &e.steps {
                        body_latex
                            .push_str(&format!("  \\item {}\n", escape_latex_math_aware(step)));
                    }
                    body_latex.push_str("\\end{enumerate}\n");
                }
                if let Some(c) = &e.callout {
                    let label = match c.kind {
                        CalloutKind::Tip => "Key Takeaway",
                        CalloutKind::Pitfall => "Common Pitfall",
                    };
                    body_latex.push_str(&format!(
                        "\\begin{{dmwcalloutbox}}{{{}}}\n{}\n\\end{{dmwcalloutbox}}\n",
                        label,
                        escape_latex_math_aware(&c.text)
                    ));
                }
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
                body_latex.push_str("\\needspace{5\\baselineskip}\n");
                body_latex.push_str("\\vspace{6pt}\n\\noindent");

                let mut badges = Vec::new();
                if let Some(diff) = q.difficulty {
                    let dlabel = match diff {
                        Difficulty::Foundational => "Foundational",
                        Difficulty::Standard => "Standard",
                        Difficulty::Challenge => "Challenge",
                    };
                    badges.push(dlabel.to_string());
                }
                if let Some(pts) = q.points {
                    badges.push(format!("{pts} pts"));
                }
                let badge_tex = if badges.is_empty() {
                    String::new()
                } else {
                    format!(
                        " \\hfill{{\\footnotesize\\color{{dmwMuted}}[{}]}}",
                        badges.join(" $\\cdot$ ")
                    )
                };

                body_latex.push_str(&format!(
                    "\\textbf{{{qnum}.}} {}{}\n",
                    escape_latex_math_aware(&q.prompt),
                    badge_tex
                ));

                if !q.parts.is_empty() {
                    body_latex.push_str(
                        "\\begin{enumerate}[label=(\\alph*),leftmargin=2em,itemsep=6pt,topsep=4pt]\n",
                    );
                    for (idx, part) in q.parts.iter().enumerate() {
                        body_latex.push_str(&format!(
                            "  \\item {}\n",
                            escape_latex_math_aware(&part.prompt)
                        ));
                        if is_student_mode {
                            if let Some(ws) = &part.workspace {
                                let part_field = format!("{field_prefix}_p{idx}");
                                body_latex.push_str(&render_workspace(ws, &part_field, use_form));
                            }
                        }
                    }
                    body_latex.push_str("\\end{enumerate}\n");
                } else if is_student_mode {
                    let default_ws = WorkspaceConfig::default();
                    let ws = q.workspace.as_ref().unwrap_or(&default_ws);
                    body_latex.push_str(&render_workspace(
                        ws,
                        &format!("{field_prefix}_work"),
                        use_form,
                    ));
                }

                body_latex.push_str(&format!("% @dmw:block_end id={}\n", q.id));

                // Render linked answers inline when in AnswerKeyInline mode
                if mode == ExportMode::AnswerKeyInline {
                    if let Some(ans_list) = answers_by_qid.get(q.id.as_str()) {
                        for ans in ans_list {
                            body_latex.push_str(&render_answer_block(ans, Some(qnum)));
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
                        body_latex.push_str(&render_answer_block(a, None));
                    }
                }
                ExportMode::AnswerKeyAppendix => {
                    let qnum = a
                        .question_id
                        .as_deref()
                        .and_then(|qid| question_numbers.get(qid).copied());
                    appendix_latex.push_str(&render_answer_block(a, qnum));
                }
            },
            Block::Diagram(dg) => {
                body_latex.push_str(&format!("\n% @dmw:block_start id={} type=diagram\n", dg.id));
                if dg.page_break_before {
                    body_latex.push_str("\\clearpage\n");
                }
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
                        body_latex.push_str(&format!(
                            "\\includegraphics[width={:.2}\\linewidth]{{{}}}\n",
                            dg.width_fraction, dg.source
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
                body_latex.push_str(&format!("% @dmw:block_end id={}\n", dg.id));
            }
        }
    }

    // Keep unused warning quiet if standalone_answers wasn't needed separately
    let _ = standalone_answers;

    let mode_label = match mode {
        ExportMode::Student => "Student Worksheet",
        ExportMode::AnswerKeyInline => "Answer Key (Inline)",
        ExportMode::AnswerKeyAppendix => "Answer Key",
    };

    let mut meta_parts = Vec::new();
    if !doc.metadata.subject.trim().is_empty() {
        meta_parts.push(escape_latex_math_aware(&doc.metadata.subject));
    }
    if let Some(d) = &doc.metadata.date {
        if !d.trim().is_empty() {
            meta_parts.push(escape_latex_math_aware(d));
        }
    }
    if let Some(dur) = &doc.metadata.duration {
        if !dur.trim().is_empty() {
            meta_parts.push(format!("Duration: {}", escape_latex_math_aware(dur)));
        }
    }

    let header_left = doc
        .metadata
        .header_left
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_else(|| escape_latex_math_aware(&doc.metadata.title));
    let header_center = doc
        .metadata
        .header_center
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_default();
    let header_right = doc
        .metadata
        .header_right
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_else(|| mode_label.to_string());
    let footer_left = doc
        .metadata
        .footer_left
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_else(|| escape_latex_math_aware(&doc.metadata.subject));
    let footer_center = doc
        .metadata
        .footer_center
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_default();
    let footer_right = doc
        .metadata
        .footer_right
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware)
        .unwrap_or_else(|| r"Page \thepage\ of \pageref{LastPage}".to_string());

    let title_tex = if doc.metadata.title.trim().is_empty() {
        None
    } else {
        Some(escape_latex_math_aware(&doc.metadata.title))
    };
    let subtitle_tex = doc
        .metadata
        .subtitle
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(escape_latex_math_aware);
    let meta_line = if meta_parts.is_empty() {
        None
    } else {
        Some(meta_parts.join(" $\\cdot$ "))
    };
    let has_header_block = title_tex.is_some() || subtitle_tex.is_some() || meta_line.is_some();

    let mut env = Environment::new();
    env.add_template("clean_mastery", CLEAN_MASTERY_TEMPLATE)?;
    let tmpl = env.get_template("clean_mastery")?;
    let rendered = tmpl.render(context! {
        font_size_pt => doc.layout.font_size_pt,
        paper_opt => paper_opt,
        margin_mm => doc.layout.margin_mm.max(12),
        accent_hex => accent_hex,
        header_left => header_left,
        header_center => header_center,
        header_right => header_right,
        footer_left => footer_left,
        footer_center => footer_center,
        footer_right => footer_right,
        has_header_block => has_header_block,
        title => title_tex,
        subtitle => subtitle_tex,
        meta_line => meta_line,
        show_student_header => doc.metadata.show_student_header,
        is_student_mode => is_student_mode,
        enable_forms => enable_forms,
        instructions => doc
            .metadata
            .instructions
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .map(escape_latex_math_aware),
        body_latex => body_latex,
        appendix_latex => if appendix_latex.is_empty() { None } else { Some(appendix_latex) },
    })?;

    Ok(rendered)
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

fn render_answer_block(a: &AnswerBlock, qnum: Option<usize>) -> String {
    let heading = match qnum {
        Some(n) => format!("Solution {n}"),
        None => "Solution".to_string(),
    };
    let mut out = format!("\n% @dmw:block_start id={} type=answer\n", a.id);
    if a.page_break_before {
        out.push_str("\\clearpage\n");
    }
    out.push_str(&format!("\\begin{{dmwanswerbox}}{{{heading}}}\n"));
    out.push_str(&format!(
        "\\textbf{{Final Answer:}} {}\n",
        escape_latex_math_aware(&a.final_answer)
    ));
    if !a.steps.is_empty() {
        out.push_str("\\begin{enumerate}[leftmargin=1.6em,itemsep=2pt,topsep=4pt]\n");
        for step in &a.steps {
            out.push_str(&format!("  \\item {}\n", escape_latex_math_aware(step)));
        }
        out.push_str("\\end{enumerate}\n");
    }
    if let Some(notes) = &a.notes {
        if !notes.trim().is_empty() {
            out.push_str(&format!(
                "\\vspace{{2pt}}{{\\small\\color{{dmwMuted}}\\textit{{Note: {}}}}}\n",
                escape_latex_math_aware(notes)
            ));
        }
    }
    out.push_str("\\end{dmwanswerbox}\n");
    out.push_str(&format!("% @dmw:block_end id={}\n", a.id));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use dmw_core::schema::{DefinitionBlock, QuestionBlock, WorksheetMetadata};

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
                }),
                Block::Answer(AnswerBlock {
                    id: "a_1".to_string(),
                    question_id: Some("q_1".to_string()),
                    final_answer: "$f'(x) = 12x^3 - 5$".to_string(),
                    steps: vec!["Apply the power rule to each term.".to_string()],
                    notes: None,
                    page_break_before: false,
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
    fn answer_key_modes_omit_forms_and_include_solutions() {
        let inline =
            render_worksheet_latex(&sample_doc(), ExportMode::AnswerKeyInline, None).unwrap();
        assert!(!inline.contains("\\begin{Form}"));
        assert!(inline.contains("12x^3 - 5"));

        let appendix =
            render_worksheet_latex(&sample_doc(), ExportMode::AnswerKeyAppendix, None).unwrap();
        assert!(!appendix.contains("\\begin{Form}"));
        assert!(appendix.contains("\\section*{Answer Key}"));
        assert!(appendix.contains("12x^3 - 5"));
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
        use dmw_core::schema::{DiagramBlock, ExplanationBlock};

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
        let appendix_tex =
            render_worksheet_latex(&doc, ExportMode::AnswerKeyAppendix, None).unwrap();
        assert!(appendix_tex.contains("% @dmw:block_start id=a_1 type=answer\n\\clearpage\n"));
    }

    #[test]
    fn page_break_before_omits_clearpage_when_false() {
        let doc = sample_doc();
        let student_tex = render_worksheet_latex(&doc, ExportMode::Student, None).unwrap();
        assert!(!student_tex.contains("\\clearpage"));

        let inline_tex = render_worksheet_latex(&doc, ExportMode::AnswerKeyInline, None).unwrap();
        assert!(!inline_tex.contains("\\clearpage"));
    }
}
