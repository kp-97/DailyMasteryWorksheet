# DailyMasteryWorksheet — User Stories

**Last Updated:** 2026-12-07  
**Reference:** [PRD.md](./PRD.md) · [ARCHITECTURE.md](./ARCHITECTURE.md)

This document catalogs user stories across all personas—**Educators**, **Students**, **AI Agents (MCP)**, and **Desktop App Users**—tagged with their current implementation status to help plan upcoming milestones.

**Status Legend:**
- `Implemented (v0.1.0)` — Shipped in the initial foundation release
- `Implemented (v0.2.0)` — Shipped in the Educator Prototype
- `Planned` — Scoped in the PRD for upcoming releases (useful for prioritization)

---

## 1. Educator — Worksheet Library & Organization

| ID | User Story | Status |
| :--- | :--- | :--- |
| **US-ED-01** | As an educator, I want to view all my locally saved worksheets in a searchable sidebar so that I can quickly find and reopen previous lessons. | `Implemented (v0.2.0)` |
| **US-ED-02** | As an educator, I want to create a new worksheet (with a clean starter template) so that I can start authoring immediately without configuring LaTeX preambles. | `Implemented (v0.2.0)` |
| **US-ED-03** | As an educator, I want to duplicate an existing worksheet so that I can create a follow-up drill or alternative version without starting from scratch. | `Implemented (v0.2.0)` |
| **US-ED-04** | As an educator, I want to delete worksheets I no longer need (with confirmation) so that my library stays uncluttered. | `Implemented (v0.2.0)` |
| **US-ED-05** | As an educator, I want to filter my library by subject or tags so that I can browse worksheets for a specific course or unit. | `Planned` |
| **US-ED-06** | As an educator, I want to save and reuse favorite Definitions or Questions in a reusable block library / question bank across multiple worksheets. | `Planned` |
| **US-ED-07** | As an educator, I want to import and export portable `.dmw.json` worksheet files so that I can back up or share editable worksheets with colleagues. | `Planned` |
| **US-ED-07a** | As an educator, I want to create and delete folders (including embedded/nested subfolders) by right-clicking on the left pane so that I can structure my library by class, term, or topic. | `Planned` |
| **US-ED-07b** | As an educator, I want to organise my documents and folders by dragging and dropping them into, out of, or between any folder so that managing large sets of worksheets stays effortless. | `Planned` |
| **US-ED-07c** | As an educator, I want to mount a local folder from my computer into the app so that my nested folder structure, `.dmw.json`, `.tex`, and compiled `.pdf` files stay synced directly with my filesystem. | `Planned` |

---

## 2. Educator — Structured Authoring & Editing

| ID | User Story | Status |
| :--- | :--- | :--- |
| **US-ED-08** | As an educator, I want to edit worksheet metadata (Title, Subtitle, Subject, Date, Duration, Instructions, and Student Header toggle) in a clean form so that every handout has consistent headers. | `Implemented (v0.2.0)` |
| **US-ED-09** | As an educator, I want to compose worksheets from repeatable pedagogical blocks (**Section**, **Definition**, **Explanation**, **Question**, **Answer**, **Diagram**) so that my handouts have predictable, low-cognitive-load structure. | `Implemented (v0.2.0)` |
| **US-ED-10** | As an educator, I want to add, edit, collapse, duplicate, delete, and reorder blocks so that I can easily refine an AI agent's first draft. | `Implemented (v0.2.0)` |
| **US-ED-11** | As an educator, I want to see instant inline KaTeX math previews while typing LaTeX expressions so that I can catch formula typos without waiting for a full PDF compile. | `Implemented (v0.2.0)` |
| **US-ED-12** | As an educator, I want to configure each Question's points, difficulty, and student workspace type (`blank`, `lined`, `grid`, `short_answer`, `none`, height, and fillable toggle) so that every problem has the right amount of room to solve. | `Implemented (v0.2.0)` |
| **US-ED-13** | As an educator, I want to link an Answer block to a specific Question block so that it automatically inherits the question number and renders inline or in the Answer Key appendix. | `Implemented (v0.2.0)` |
| **US-ED-14** | As an educator, I want to embed TikZ/PGFPlots math diagrams directly in a Diagram block so that plots and geometric figures match the worksheet's typography. | `Implemented (v0.2.0)` |
| **US-ED-15** | As an educator, I want to see red inline error banners directly on the specific block that caused a validation or LaTeX error so that I can fix problems without reading raw TeX logs. | `Implemented (v0.2.0)` |
| **US-ED-16** | As an educator, I want drag-and-drop block reordering and a quick-insert LaTeX math snippet palette (fractions, integrals, matrices, aligned equations) so that editing feels fast and ergonomic. | `Planned` |
| **US-ED-17** | As an educator, I want to edit multi-part sub-questions `(a)`, `(b)`, `(c)` with per-part workspaces directly in the Question block UI. | `Planned` |
| **US-ED-18** | As an educator, I want to upload local SVG or PNG/JPG images into Diagram blocks (with automatic vector SVG-to-PDF conversion) so that I don't have to write TikZ for every visual. | `Planned` |
| **US-ED-18b** | As an educator, I want to be able to edit the header and footer of the document (e.g., course code, school/teacher name, left/right header & footer text) so that exported handouts match my class branding. | `Planned` |

---

## 3. Educator — Live Preview, Print Styling & Export

| ID | User Story | Status |
| :--- | :--- | :--- |
| **US-ED-19** | As an educator, I want edits to automatically recompile and refresh the embedded PDF preview (debounced) without flashing any terminal windows so that I can verify layout in real time. | `Implemented (v0.2.0)` |
| **US-ED-20** | As an educator, I want to switch the live preview between **Student PDF**, **Answer Key (Inline)**, **Answer Key (Appendix)**, and **LaTeX Source (`.tex`)** with one click. | `Implemented (v0.2.0)` |
| **US-ED-21** | As an educator, I want to choose paper size (`A4` / `US Letter`), toggle **Fillable PDF Forms**, and toggle **Grayscale-Safe Print** styling so that worksheets look clean on classroom printers. | `Implemented (v0.2.0)` |
| **US-ED-22** | As an educator, I want to export a **Fillable Student PDF**, a **Flat Print Student PDF**, an **Answer Key PDF** (inline or appendix), or raw **`.tex`** source via a native Save dialog. | `Implemented (v0.2.0)` |
| **US-ED-23** | As an educator, I want to switch between multiple curated layout presets (*Clean Mastery*, *Compact Drill*, *Exam Sheet*) to match different teaching formats. | `Planned` |
| **US-ED-24** | As an educator, I want a one-click "Export Both (Student + Answer Key)" action and `.zip` export (`.tex` + external assets) for archiving or opening in Overleaf. | `Planned` |
| **US-ED-25** | As an educator, I want to toggle between Educator mode and Student mode so that I can experience the worksheet exactly as a student sees and completes it. | `Planned` |

---

## 4. Educator + AI Agent — Human-in-the-Loop MCP Workflow

| ID | User Story | Status |
| :--- | :--- | :--- |
| **US-AI-01** | As an educator, I want a one-click "Connect AI Agent (MCP)" modal that shows the local `dmw-mcp` binary path, a copyable JSON config snippet, and an example prompt so that I can connect my AI agent in under 2 minutes. | `Implemented (v0.2.0)` |
| **US-AI-02** | As an AI agent, I want to create a complete multi-block STEM worksheet in one call (`create_worksheet` / `add_blocks_batch`) using strongly typed JSON schemas so that I never break LaTeX preambles. | `Implemented (v0.2.0)` |
| **US-AI-03** | As an AI agent, I want to list, inspect, update, reorder, and delete blocks with optimistic `revision` checks so that I can safely refine an existing worksheet without clobbering human edits. | `Implemented (v0.2.0)` |
| **US-AI-04** | As an AI agent, I want `validate_worksheet` and `compile_worksheet` to return structured `block_id`-level diagnostics so that I can self-correct any math or TikZ typo without rewriting the entire document. | `Implemented (v0.2.0)` |
| **US-AI-05** | As an educator, I want the desktop app to automatically refresh and notify me (*"Updated by MCP agent"*) when my AI agent creates or modifies a worksheet while the app is open. | `Implemented (v0.2.0)` |
| **US-AI-06** | As an AI agent, I want to read `worksheet://list`, `worksheet://{id}/json`, and `worksheet://{id}/tex` MCP resources and export PDFs via `export_worksheet`. | `Implemented (v0.2.0)` |
| **US-AI-07** | As an AI agent host, I want optional local Streamable HTTP MCP transport (`127.0.0.1`) and built-in MCP prompt templates (e.g., *"20-minute daily mastery drill"*) for persistent multi-client workflows. | `Planned` |

---

## 5. Student — Digital Form Filling & Paper Printing

| ID | User Story | Status |
| :--- | :--- | :--- |
| **US-ST-01** | As a student, I want downloaded Student PDFs to have interactive fillable form fields (Name, Date, Class, and per-question work/answer areas) so that I can type and save my work directly in Chrome, Edge, Adobe Acrobat, or macOS Preview. | `Implemented (v0.2.0)` |
| **US-ST-02** | As a student, I want every question's form field to have a unique identifier so that typing an answer in Question 1 never overwrites or mirrors into Question 2. | `Implemented (v0.2.0)` |
| **US-ST-03** | As a student, I want Student PDFs to hide all solutions while providing clean, generously sized work areas (`blank`, `lined`, `grid`, `short_answer`) so that I can practice without spoilers. | `Implemented (v0.2.0)` |
| **US-ST-04** | As a student, I want the PDF to look appropriate when printed on paper (blank or filled)—with ink-conscious grayscale contrast, printer-safe margins (`>= 18mm`), `Page X of Y` footers, and borderless/clean form guides instead of clunky input boxes. | `Implemented (v0.2.0)` |
| **US-ST-05** | As a self-directed student, I want to check my work against a cleanly formatted Answer Key (inline or appendix) after finishing the worksheet. | `Implemented (v0.2.0)` |

---

## 6. Installation, Offline Reliability & Updates

| ID | User Story | Status |
| :--- | :--- | :--- |
| **US-SYS-01** | As a desktop user, I want to see a clean, dismissible **New Release Available** banner when a newer version is published on GitHub Releases, with one-click signed **Install & Restart** or **View Release**. | `Implemented (v0.1.0)` |
| **US-SYS-02** | As a desktop user, I want to manually click **Check for Updates** at any time to confirm whether I am on the latest version. | `Implemented (v0.1.0)` |
| **US-SYS-03** | As an educator, I want all my worksheets, assets, and PDF builds stored locally in SQLite so that the app works offline with no cloud account required. | `Implemented (v0.2.0)` |
| **US-SYS-04** | As a first-time user, I want clear status feedback when Tectonic is missing or warming its local package cache so that first-run setup is never mysterious. | `Implemented (v0.2.0)` |
| **US-SYS-05** | As a non-technical educator, I want the desktop installer to bundle the prebuilt `tectonic` sidecar and `dmw-mcp` binary automatically so that I never have to install Rust or a LaTeX engine separately. | `Planned` |
| **US-SYS-06** | As a power user, I want a Settings screen to configure a custom system `xelatex` / `lualatex` fallback engine for niche STEM LaTeX packages. | `Planned` |
