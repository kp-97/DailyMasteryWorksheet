# DailyMasteryWorksheet — Product Requirements Document (PRD)

**Version:** 1.0  
**Status:** Draft  
**Last Updated:** 2026-12-07  
**Repository:** `DailyMasteryWorksheet`

---

## 1. Executive Summary

**DailyMasteryWorksheet** is a local-first, full-stack desktop application with native **Model Context Protocol (MCP)** connectivity designed to create clean, uncluttered, publication-grade STEM and mathematics worksheets.

Unlike traditional document editors (which require manual formatting and struggle with math) or raw LaTeX workflows (which are fragile for both humans and AI agents), DailyMasteryWorksheet uses a **structured repeatable block model** as its single source of truth. Both **humans** (via a modern desktop UI) and **AI agents** (via MCP tools) author worksheets by composing typed pedagogical blocks—**Definition**, **Explanation**, **Question**, **Answer**, and **Diagram**—which are deterministically compiled into clean **LaTeX (`.tex`)** and rendered to **PDF**.

---

## 2. Problem Statement

Creating high-quality STEM worksheets that help students learn faster is unexpectedly hard:

1. **Cluttered Layouts Hurt Learning:** Visual noise, inconsistent spacing, cramped equations, and arbitrary styling increase cognitive load. Effective worksheets rely on predictable, uncluttered visual patterns that students recognize immediately.
2. **Raw LaTeX Is Fragile for Humans and AI Agents:** While LaTeX produces unmatched mathematical typography, authoring raw `.tex` directly is error-prone. AI agents frequently break compilation via unescaped characters, missing packages, broken environments, or bad page breaks—and debugging cryptic TeX logs slows down iteration.
3. **Word Processors & Design Tools Fall Short for STEM:** Tools like Google Docs, Word, or Canva lack publication-grade math typesetting, native vector math diagrams (TikZ/PGFPlots), and automatic separation of student handouts from teacher answer keys.
4. **No Shared Canvas Between Humans and AI Agents:** Today, if an AI generates a worksheet, the user gets a static text blob or broken `.tex` file. There is no reliable, structured desktop workspace where an AI agent can draft a worksheet via MCP and a human can immediately inspect the live PDF, tweak a question or diagram, and export both Student and Answer Key PDFs.

---

## 3. Target Users & Personas

| Persona | Primary Interface | Goals & Needs |
| :--- | :--- | :--- |
| **Educators, Tutors & Curriculum Designers** | Desktop UI + occasional AI assistance | Quickly assemble daily practice sheets with consistent styling; export separate Student Worksheets and Teacher Answer Keys; download `.tex` or `.pdf`. |
| **Self-Directed STEM Students** | AI Agent (via MCP) + Desktop UI | Ask an AI tutor to generate targeted daily mastery drills (e.g., "5 integration-by-parts problems with worked solutions and area-under-curve plots"), print cleanly, and check answers afterward. |
| **AI Agents & Automated Study Pipelines** | MCP Server (`stdio` / local HTTP) | Programmatically create, validate, update, compile, and export worksheets with strict schemas and actionable block-level error diagnostics. |

---

## 4. Core Product Principles

1. **Uncluttered by Construction:** Margins, whitespace, typography, and block spacing are governed by curated templates. Neither humans nor AI agents can accidentally break page layout.
2. **Repeatable Pedagogical Blocks:** Every worksheet is composed from a small, consistent vocabulary of learning blocks so students spend mental energy on the *material*, not deciphering the page.
3. **Agent-First Reliability:** AI agents interact with a strongly typed block schema—never fragile document preambles. Every compilation error maps back to a specific `block_id` so agents can self-correct deterministically.
4. **Single Source of Truth, Dual Output:** Every worksheet produces both a **Student Worksheet** (clean work space, answers hidden) and a **Teacher / Answer Key** (worked solutions inline or in an appendix), plus raw **`.tex`** source.
5. **Fillable Digitally, Clean on Paper:** Downloaded Student PDFs are **interactive fillable PDF forms** (AcroForm) so students can type answers directly in any standard PDF viewer—while remaining **print-appropriate** with ink-conscious styling, printer-safe margins, high-contrast grayscale legibility, and subtle form guides that look natural when printed blank or completed.
6. **Local-First & Offline-Capable:** All worksheets, assets, and PDF builds run locally on the user's machine with no required cloud account or recurring SaaS dependency.

---

## 5. Functional Requirements

### 5.1 Repeatable Block System

All worksheet content is represented as an ordered list of typed blocks. Every block supports inline LaTeX math (`$...$`) and display math (`\[...\]` / `align*`).

#### 1. Definition Block (`definition`)
Introduces core terminology, theorems, formulas, or laws with high visual clarity.
- **Fields:**
  - `term` (required): Name of the concept/theorem (e.g., *Fundamental Theorem of Calculus*).
  - `statement` (required): Formal definition or formula (supports LaTeX math).
  - `intuition` (optional): Plain-English explanation or "why it matters" note.
  - `notation` (optional): Key symbols and units list.
- **Visual Treatment:** Subtle left-accented callout box (`tcolorbox`), bold term header, generous internal padding.

#### 2. Explanation Block (`explanation`)
Provides structured conceptual teaching or worked examples before practice.
- **Fields:**
  - `title` (required): Concise heading (e.g., *How to Choose $u$ and $dv$*).
  - `body` (required): Structured prose and equations.
  - `steps` (optional): Ordered list of numbered walkthrough steps (ideal for worked examples).
  - `callout` (optional): Highlighted *Key Takeaway* or *Common Pitfall* tip.
- **Visual Treatment:** Clean, unboxed or lightly framed editorial flow with clear vertical rhythm and step indentation.

#### 3. Question Block (`question`)
Represents a practice problem for the student to solve.
- **Fields:**
  - `id` (required, unique): Stable identifier used to link `AnswerBlock`s.
  - `prompt` (required): Main problem statement (supports LaTeX math).
  - `parts` (optional): Ordered sub-questions rendered as `(a)`, `(b)`, `(c)`, each with its own prompt and optional workspace config.
  - `difficulty` (optional): `foundational` | `standard` | `challenge`.
  - `points` (optional): Numeric mark allocation (e.g., `4 pts`).
  - `workspace` (optional): Student work area rendered in Student Mode (with interactive fillable PDF form fields enabled by default):
    - `blank` (configurable height, e.g., `3cm`, `5cm`; includes a borderless/clean multiline PDF text field for digital entry while printing as open handwriting space)
    - `lined` (number of ruled lines; includes a multiline PDF text field aligned with subtle print-friendly horizontal rules)
    - `grid` (graph/dot grid box with configurable height for sketching/plotting, with an optional fillable short-answer box beneath it)
    - `short_answer` (single-line fillable response field with a clean underline/box for concise answers)
    - `none` (compact problem list)
  - `fillable` (optional, default `true`): Controls whether interactive PDF form fields are embedded for this question's workspace in Student Mode.
- **Visual Treatment:** Auto-numbered (`1.`, `2.`, ...), clear question hierarchy, never splits a short prompt awkwardly across a page break.

#### 4. Answer Block (`answer`)
Contains the final answer and step-by-step worked solution.
- **Fields:**
  - `question_id` (optional): Links this answer to a specific `QuestionBlock` (automatically inherits its question number).
  - `final_answer` (required): Concise, boxed/highlighted final result.
  - `steps` (optional): Step-by-step worked solution with math derivations and brief justifications.
  - `notes` (optional): Alternative method or grading rubric note.
- **Export Mode Behavior:**
  - **Student Mode:** Completely omitted from the compiled PDF.
  - **Answer Key (Inline) Mode:** Rendered immediately beneath its linked `QuestionBlock` in a distinct muted accent style.
  - **Answer Key (Appendix) Mode:** Collected automatically into a clean *Solutions* section at the end of the document.

#### 5. Diagram Block (`diagram`)
Embeds crisp, publication-quality STEM visuals.
- **Supported Sources:**
  - `tikz`: Native LaTeX TikZ / PGFPlots code (compiled directly by the LaTeX engine for exact font & math label matching).
  - `svg`: Vector SVG markup or local `.svg` file (automatically converted to vector PDF for crisp LaTeX inclusion).
  - `image`: Local PNG/JPG asset.
- **Fields:**
  - `kind`: `tikz` | `svg` | `image`
  - `source`: Inline code (for `tikz`/`svg`) or relative asset path (for `image`/`svg`).
  - `caption` (optional): Figure caption.
  - `alt_text` (optional): Accessibility description and AI context.
  - `width`: Constrained percentage of text width (default `0.75`, min `0.2`, max `1.0`) to enforce uncluttered proportions.
  - `alignment`: `center` (default) | `left` | `right`.

#### 6. Structural Elements (Supporting Metadata)
- **Worksheet Header:** Title, Subtitle/Topic, Subject, Date, optional Student Name / Date / Score header bar (rendered with fillable PDF text fields over clean underlines in Student Mode so it works both digitally and on paper), optional Duration & Instructions.
- **Section Block (`section`):** Clean section header (e.g., *Part I: Core Concepts*, *Part II: Guided Practice*) with optional `page_break_before` flag.

#### 7. Interactive PDF Forms & Print-Ready Design
Downloaded Student PDFs must work seamlessly for **both digital completion and physical printing**:
- **Fillable PDF Forms (AcroForm):**
  - Student header fields (Name, Date, Class/Period) and `QuestionBlock` workspaces compile into standards-compliant interactive PDF form fields so students can type, save, and submit their completed worksheet in standard PDF viewers (Adobe Acrobat, Chrome, Edge, macOS Preview, tablet PDF apps).
  - Every form field has a deterministic, unique field name (e.g., `student_name`, `q_01_work`, `q_01_a_work`) so student entries never collide or mirror across questions.
  - Answer Key PDFs remain static/non-fillable.
- **Print-Appropriate Layout & Styling:**
  - **Ink-Conscious & Grayscale-Safe:** High-contrast dark body text on white paper, subtle muted borders/accents, and no heavy solid dark fills so worksheets print crisply on both color and monochrome/grayscale classroom printers.
  - **Clean Form Appearance on Paper:** Form fields use transparent backgrounds and hairline/underline or minimal frame styling (suppressing heavy default PDF viewer input boxes) so a blank printed worksheet looks like a traditional publication-grade paper handout, and a filled printed worksheet renders typed answers cleanly in place.
  - **Printer-Safe Pagination:** Generous page margins (`>= 18mm` / `0.7in`) suitable for standard printers, stapling, or hole-punching; consistent running headers/footers with `Page X of Y`; and automatic keep-together rules to avoid awkward page splits.

---

### 5.2 Desktop Application UI Requirements (Human Workflow)

1. **Workspace Library:**
   - List, search, filter (by subject/tag), create, duplicate, and delete worksheets stored locally.
   - Import/export portable `.dmw.json` worksheet files.
2. **Split-Pane Block Editor & Live Preview:**
   - **Left Pane (Structured Editor):**
     - Add, edit, duplicate, collapse, and drag-and-drop reorder blocks.
     - Inline **KaTeX** live preview for math expressions while typing (instant feedback without waiting for LaTeX compilation).
     - Quick-insert palette for common STEM LaTeX snippets (fractions, integrals, matrices, aligned equations).
     - Inline visual indicators for validation warnings or LaTeX compile errors tied to specific blocks.
   - **Right Pane (Compiled Output Preview):**
     - Embedded **PDF viewer** showing the actual compiled LaTeX PDF with zoom and page navigation.
     - One-click preview mode switcher: **Student View** | **Answer Key (Inline)** | **Answer Key (Appendix)**.
     - Optional **LaTeX Source (`.tex`)** read-only inspector tab with syntax highlighting and line-to-block mapping.
3. **Curated Layout Presets:**
   - Users select from vetted, uncluttered, print-ready presets (e.g., *Clean Mastery*, *Compact Drill*, *Exam Sheet*) with paper size (`A4` / `US Letter`), base font size (`10pt` / `11pt` / `12pt`), and an optional **High-Contrast / Print-Only Grayscale** toggle.
4. **Export Actions:**
   - Export **Student PDF** (fillable interactive AcroForm by default, with an optional toggle to export a flat non-interactive print PDF), **Answer Key PDF**, or **Both**.
   - Export **LaTeX Source (`.tex`)** (or `.zip` bundle if external image/SVG assets are used) so users can open or archive it in Overleaf or local TeX editors.
5. **Live MCP Synchronization:**
   - When an external AI agent creates or modifies a worksheet via MCP, the open desktop app reflects changes in real time with a subtle status indicator (e.g., *"Updated by MCP agent"*), allowing seamless human-in-the-loop review.

---

### 5.3 MCP Connectivity Requirements (AI Agent Workflow)

DailyMasteryWorksheet exposes a standards-compliant **MCP Server** allowing any MCP-compatible host (Claude Desktop, Cursor, Antigravity, custom agent scripts) to author and build worksheets reliably.

1. **Transport Support:**
   - **`stdio`** (primary for desktop MCP clients launching the bundled CLI/server binary).
   - **Local Streamable HTTP** (`127.0.0.1`, opt-in when the desktop app is running) for persistent multi-client connections.
2. **Core MCP Tool Capabilities:**
   - **Worksheet Management:** `list_worksheets`, `get_worksheet`, `create_worksheet`, `update_worksheet_metadata`, `delete_worksheet`.
   - **Block Authoring:** `add_block`, `add_blocks_batch`, `update_block`, `delete_block`, `reorder_blocks`.
   - **Validation & Compilation:** `validate_worksheet`, `compile_worksheet` (returns `.tex` path, PDF path, page count, and structured block-level errors if any), `get_latex_source`.
   - **Export:** `export_pdf` (with `mode: "student" | "answer_key_inline" | "answer_key_appendix"` and output path).
3. **MCP Resources:**
   - `worksheet://list` — Catalog of local worksheets.
   - `worksheet://{id}/json` — Canonical JSON representation.
   - `worksheet://{id}/tex` — Generated LaTeX source.
4. **Agent Self-Correction Contract:**
   - Schema errors return exact JSON path and expected types.
   - LaTeX compilation failures return structured diagnostics: `{ block_id, severity, message, latex_snippet, line_number }` so the agent can patch the exact offending block without rewriting the entire worksheet.

---

## 6. Non-Functional Requirements

| Category | Requirement |
| :--- | :--- |
| **Performance** | Block editor typing latency < 16ms; typical 2–4 page worksheet compiles to PDF in < 2.5 seconds (with warm Tectonic cache). |
| **Reliability** | 100% deterministic `.tex` generation; plain-text fields are automatically escaped so special characters (`%`, `&`, `_`, `#`, `$`) never break LaTeX outside math mode. |
| **Cross-Platform** | Runs natively on Windows, macOS, and Linux via Tauri v2. |
| **Zero-Config Setup** | Bundles the prebuilt **Tectonic CLI binary as a Tauri sidecar** (per OS/arch) so users get crash-isolated LaTeX compilation without installing a 4 GB TeX Live distribution, while supporting optional system `lualatex`/`xelatex` for advanced TikZ packages. |
| **Security** | LaTeX compilation always runs with shell escape disabled (`--no-shell-escape`), denylisted dangerous primitives (`\write18`, `\openin`, arbitrary `\input`), isolated temp build directories, and strict execution timeouts. |
| **Print & PDF Form Compatibility** | Student PDFs use standards-compliant AcroForm fields that can be filled and saved in Adobe Acrobat, Chrome, Edge, and macOS Preview, while printing cleanly (both blank and filled) on A4 and US Letter monochrome or color printers. |
| **Data Durability** | Local SQLite database in WAL mode with optimistic concurrency (`revision` numbers) to prevent race conditions between UI edits and MCP tool calls. |

---

## 7. Phased Roadmap

### Phase 1 — MVP (v0.1)
- Canonical Block JSON schema + Rust validation (`definition`, `explanation`, `question`, `answer`, `diagram`, `section`).
- Deterministic LaTeX compiler with 1 curated uncluttered, print-ready preset (*Clean Mastery*), fillable Student PDF forms (AcroForm), and Student / Answer Key export modes.
- Tectonic CLI sidecar PDF compilation pipeline with block-level error mapping (`% @block:<id>`).
- Tauri + React/TS desktop app with split-pane block editor (KaTeX inline math preview) and embedded PDF preview.
- MCP server (`stdio`) with core CRUD, batch block authoring, validation, and PDF compilation tools.

### Phase 2 — Enhanced STEM & Polish (v0.5)
- TikZ/PGFPlots preview helpers and automatic SVG-to-vector-PDF conversion.
- Additional layout presets (*Compact Drill*, *Exam Sheet*) and customizable workspace types (lined, graph grid, blank).
- Live UI sync when MCP agents edit an active worksheet.
- System TeX Live / MiKTeX fallback option in Settings for niche LaTeX packages.

### Phase 3 — Ecosystem & Mastery Workflows (v1.0)
- Reusable block library / question bank (save & reuse favorite definitions or questions across worksheets).
- Multi-worksheet mastery sets / daily series templates.
- MCP Prompt templates (e.g., *"Generate a 20-minute daily mastery worksheet on topic X"*).
- Portable `.dmw.json` & `.tex`+assets `.zip` export/import.

---

## 8. Key Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **Tectonic missing niche TikZ/STEM packages or offline first-run** | Build fails on first compile without internet or with exotic packages | Pre-cache core STEM package bundle; provide clear progress indicator on first download; support fallback to local `lualatex`/`xelatex`. |
| **AI agents generating broken TikZ or unbalanced LaTeX math** | PDF compilation fails | Run fast pre-flight math delimiter & denylist validation; emit `% @block:<id>` source markers in `.tex` so TeX errors map directly back to the broken block for automatic agent retry. |
| **Concurrent edits from UI and MCP agent** | Lost edits or corrupted state | Use SQLite WAL mode with per-worksheet `revision` checks and push live update events from the backend to the UI. |
| **Over-cluttered templates** | Violates core product value | Constrain styling to vetted layout presets rather than exposing arbitrary CSS/LaTeX preamble overrides in the main UX. |
