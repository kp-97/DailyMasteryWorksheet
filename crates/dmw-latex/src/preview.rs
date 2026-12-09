use std::path::Path;
use std::sync::Arc;

use hayro::hayro_interpret::InterpreterSettings;
use hayro::hayro_syntax::Pdf;
use hayro::vello_cpu::color::palette::css::WHITE;
use hayro::vello_cpu::Pixmap;
use hayro::{render, PixmapSettings, RenderCache, RenderSettings};
use serde::{Deserialize, Serialize};

pub const DEFAULT_PREVIEW_DPI: u16 = 150;
pub const MIN_PREVIEW_DPI: u16 = 72;
pub const MAX_PREVIEW_DPI: u16 = 200;
pub const MAX_PREVIEW_PAGES_PER_CALL: usize = 6;

const PDF_POINTS_PER_INCH: f32 = 72.0;
const INK_CHANNEL_THRESHOLD: u8 = 245;
const MIN_INK_PIXELS_PER_ROW: usize = 3;
const FOOTER_BAND_RATIO: f32 = 0.09;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PageVisualMetrics {
    pub page: usize,
    pub width_pt: f32,
    pub height_pt: f32,
    pub width_px: u16,
    pub height_px: u16,
    pub ink_coverage_pct: f32,
    pub bottom_whitespace_pct: f32,
}

#[derive(Debug, Clone)]
pub struct RenderedPreviewPage {
    pub metrics: PageVisualMetrics,
    pub png_bytes: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct RenderedPdfPreview {
    pub total_pages: usize,
    pub dpi: u16,
    pub pages: Vec<RenderedPreviewPage>,
}

pub fn clamp_preview_dpi(dpi: Option<u16>) -> u16 {
    dpi.unwrap_or(DEFAULT_PREVIEW_DPI)
        .clamp(MIN_PREVIEW_DPI, MAX_PREVIEW_DPI)
}

pub fn resolve_requested_pages(
    total_pages: usize,
    requested: Option<&[usize]>,
) -> Result<Vec<usize>, String> {
    if total_pages == 0 {
        return Ok(Vec::new());
    }

    let pages: Vec<usize> = match requested {
        None | Some([]) => (1..=total_pages.min(MAX_PREVIEW_PAGES_PER_CALL)).collect(),
        Some(list) => {
            let mut deduped = Vec::new();
            for &p in list {
                if p == 0 || p > total_pages {
                    return Err(format!(
                        "Requested page {p} is out of range (worksheet has {total_pages} page(s))."
                    ));
                }
                if !deduped.contains(&p) {
                    deduped.push(p);
                }
            }
            if deduped.len() > MAX_PREVIEW_PAGES_PER_CALL {
                return Err(format!(
                    "Requested {} pages, which exceeds the maximum of {MAX_PREVIEW_PAGES_PER_CALL} pages per call. Request pages in smaller batches.",
                    deduped.len()
                ));
            }
            deduped
        }
    };

    Ok(pages)
}

/// Renders selected 1-based pages of a PDF file to PNG bytes in pure Rust using `hayro`,
/// and computes per-page visual whitespace/ink-coverage metrics.
pub fn render_pdf_preview(
    pdf_path: &Path,
    requested_pages: Option<&[usize]>,
    dpi: Option<u16>,
) -> Result<RenderedPdfPreview, String> {
    let pdf_bytes = std::fs::read(pdf_path)
        .map_err(|e| format!("Failed to read compiled PDF '{}': {e}", pdf_path.display()))?;
    render_pdf_bytes_preview(pdf_bytes, requested_pages, dpi)
}

/// Renders selected 1-based pages from in-memory PDF bytes to PNG bytes.
pub fn render_pdf_bytes_preview(
    pdf_bytes: Vec<u8>,
    requested_pages: Option<&[usize]>,
    dpi: Option<u16>,
) -> Result<RenderedPdfPreview, String> {
    let pdf = Pdf::new(Arc::new(pdf_bytes))
        .map_err(|e| format!("Failed to parse PDF for preview rendering: {e:?}"))?;

    let pdf_pages = pdf.pages();
    let total_pages = pdf_pages.len();
    let selected = resolve_requested_pages(total_pages, requested_pages)?;

    let effective_dpi = clamp_preview_dpi(dpi);
    let scale = effective_dpi as f32 / PDF_POINTS_PER_INCH;

    let cache = RenderCache::new();
    let interpreter_settings = InterpreterSettings::default();
    let render_settings = RenderSettings::default();
    let pixmap_settings = PixmapSettings {
        x_scale: scale,
        y_scale: scale,
        bg_color: WHITE,
    };

    let mut rendered_pages = Vec::with_capacity(selected.len());
    for page_num in selected {
        let page = &pdf_pages[page_num - 1];
        let (width_pt, height_pt) = page.render_dimensions();
        let pixmap = render(
            page,
            &cache,
            &interpreter_settings,
            &render_settings,
            &pixmap_settings,
        );

        let width_px = pixmap.width();
        let height_px = pixmap.height();
        let (ink_coverage_pct, bottom_whitespace_pct) = analyze_pixmap_metrics(&pixmap);

        let png_bytes = pixmap
            .into_png()
            .map_err(|e| format!("Failed to encode page {page_num} as PNG: {e}"))?;

        rendered_pages.push(RenderedPreviewPage {
            metrics: PageVisualMetrics {
                page: page_num,
                width_pt: round1(width_pt),
                height_pt: round1(height_pt),
                width_px,
                height_px,
                ink_coverage_pct,
                bottom_whitespace_pct,
            },
            png_bytes,
        });
    }

    Ok(RenderedPdfPreview {
        total_pages,
        dpi: effective_dpi,
        pages: rendered_pages,
    })
}

fn round1(value: f32) -> f32 {
    (value * 10.0).round() / 10.0
}

/// Computes `(ink_coverage_pct, bottom_whitespace_pct)` from an RGBA8 pixmap rendered on white.
///
/// The bottom whitespace calculation ignores the bottom 9% footer margin band so that page
/// numbers/footers do not mask a mostly empty trailing page.
pub(crate) fn analyze_pixmap_metrics(pixmap: &Pixmap) -> (f32, f32) {
    let width = pixmap.width() as usize;
    let height = pixmap.height() as usize;
    if width == 0 || height == 0 {
        return (0.0, 100.0);
    }

    let bytes = pixmap.data_as_u8_slice();
    let total_pixels = width * height;
    let mut ink_pixels = 0usize;

    let footer_band_rows = ((height as f32) * FOOTER_BAND_RATIO).round() as usize;
    let body_bottom_row = height.saturating_sub(footer_band_rows).max(1);
    let mut last_body_ink_row: Option<usize> = None;

    for row in 0..height {
        let row_start = row * width * 4;
        let mut row_ink = 0usize;
        for col in 0..width {
            let idx = row_start + col * 4;
            let r = bytes[idx];
            let g = bytes[idx + 1];
            let b = bytes[idx + 2];
            if r < INK_CHANNEL_THRESHOLD
                || g < INK_CHANNEL_THRESHOLD
                || b < INK_CHANNEL_THRESHOLD
            {
                row_ink += 1;
            }
        }
        ink_pixels += row_ink;
        if row < body_bottom_row && row_ink >= MIN_INK_PIXELS_PER_ROW {
            last_body_ink_row = Some(row);
        }
    }

    let ink_coverage_pct = round1((ink_pixels as f32 / total_pixels as f32) * 100.0);
    let bottom_whitespace_pct = match last_body_ink_row {
        Some(last_row) => {
            let empty_rows = body_bottom_row.saturating_sub(last_row + 1);
            round1((empty_rows as f32 / body_bottom_row as f32) * 100.0)
        }
        None => 100.0,
    };

    (ink_coverage_pct, bottom_whitespace_pct)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_and_validates_requested_pages() {
        assert_eq!(resolve_requested_pages(3, None).unwrap(), vec![1, 2, 3]);
        assert_eq!(
            resolve_requested_pages(10, None).unwrap(),
            vec![1, 2, 3, 4, 5, 6]
        );
        assert_eq!(
            resolve_requested_pages(5, Some(&[2, 2, 4])).unwrap(),
            vec![2, 4]
        );
        assert!(resolve_requested_pages(3, Some(&[0])).is_err());
        assert!(resolve_requested_pages(3, Some(&[4])).is_err());
        assert!(resolve_requested_pages(10, Some(&[1, 2, 3, 4, 5, 6, 7])).is_err());
    }

    #[test]
    fn clamps_dpi_within_bounds() {
        assert_eq!(clamp_preview_dpi(None), DEFAULT_PREVIEW_DPI);
        assert_eq!(clamp_preview_dpi(Some(30)), MIN_PREVIEW_DPI);
        assert_eq!(clamp_preview_dpi(Some(600)), MAX_PREVIEW_DPI);
        assert_eq!(clamp_preview_dpi(Some(120)), 120);
    }
}
