use dmw_core::schema::{Alignment, DiagramBlock, DiagramKind, DiagramPlacement, EmbeddedDiagram};

use crate::escape::escape_latex_math_aware;

pub(super) fn render_diagram_block(dg: &DiagramBlock) -> String {
    let mut out = format!("\n% @dmw:block_start id={} type=diagram\n", dg.id);
    if dg.page_break_before {
        out.push_str("\\clearpage\n");
    }
    out.push_str(&format!("\\dmwblockmarker{{START}}{{{}}}\n", dg.id));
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
    out.push_str(align_begin);
    out.push('\n');
    match dg.kind {
        DiagramKind::Tikz => {
            out.push_str(&dg.source);
            out.push('\n');
        }
        DiagramKind::Image | DiagramKind::Svg => {
            let staged = crate::assets::diagram_staged_filename(dg.kind, &dg.source)
                .unwrap_or_else(|| dg.source.clone());
            out.push_str(&format!(
                "\\includegraphics[width={:.2}\\linewidth]{{{}}}\n",
                dg.width_fraction, staged
            ));
        }
    }
    if let Some(cap) = &dg.caption {
        if !cap.trim().is_empty() {
            out.push_str(&format!(
                "\\\\[3pt]{{\\small\\color{{dmwMuted}}\\textit{{{}}}}}\n",
                escape_latex_math_aware(cap)
            ));
        }
    }
    out.push_str(align_end);
    out.push('\n');
    out.push_str(&format!("\\dmwblockmarker{{END}}{{{}}}\n", dg.id));
    out.push_str(&format!("% @dmw:block_end id={}\n", dg.id));
    out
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
