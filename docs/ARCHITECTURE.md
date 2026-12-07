# DailyMasteryWorksheet — System Architecture Document

**Version:** 1.0  
**Status:** Draft  
**Last Updated:** 2026-12-07  
**Stack:** Tauri v2 (Rust) + React/TypeScript + Canonical Block IR → LaTeX → PDF (Tectonic / TeX Live) + MCP

---

## 1. Architectural Overview

DailyMasteryWorksheet is structured around a **shared Rust core (`dmw-core` + `dmw-latex`)** that powers both the **Tauri desktop application** and the **MCP server**. Both humans and AI agents operate on the exact same **Canonical Block JSON** data model, ensuring identical validation, deterministic LaTeX generation, and consistent PDF output.

```mermaid
flowchart TB
    subgraph Clients["Clients"]
        Human["Human User"]
        Agent["AI Agent (Claude, Cursor, Antigravity, etc.)"]
    end

    subgraph Desktop["Tauri v2 Desktop App (dmw-tauri)"]
        UI["React + TypeScript UI\n(Block Editor, KaTeX Preview, PDF.js Viewer)"]
        IPC["Tauri Commands & Event Bus"]
    end

    subgraph MCP["MCP Server (dmw-mcp)"]
        MCPTransport["stdio / Local Streamable HTTP"]
        MCPTools["MCP Tools & Resources"]
    end

    subgraph Core["Shared Rust Core"]
        Domain["dmw-core\n(Schema, Validation, Revisioning, Storage)"]
        Compiler["dmw-latex\n(Sanitizer, Template Engine, Source Mapper)"]
        Runner["PDF Build Runner\n(Tectonic Primary / TeX Live Fallback)"]
    end

    subgraph Storage["Local Storage"]
        DB["SQLite (WAL Mode)\nworksheets.db"]
        Assets["Asset Store & Build Cache\n(.svg, .png, .tex, .pdf)"]
    end

    Human --> UI
    UI <--> IPC
    IPC <--> Domain
    IPC <--> Compiler
    IPC <--> Runner

    Agent <--> MCPTransport
    MCPTransport <--> MCPTools
    MCPTools <--> Domain
    MCPTools <--> Compiler
    MCPTools <--> Runner

    Domain <--> DB
    Domain <--> Assets
    Compiler --> Runner
    Runner --> Assets
    MCPTools -. "Live Sync Event (Local IPC)" .-> IPC
```

### Key Architectural Decisions

1. **Tauri v2 (Rust) + React/TypeScript:** Lightweight native desktop binary, strong memory safety, and zero need to bundle Chromium for PDF printing because PDFs are compiled natively via LaTeX.
2. **Rust Workspace Monorepo:** Sharing `dmw-core` and `dmw-latex` across `dmw-tauri` and `dmw-mcp` eliminates schema drift between the desktop UI and the MCP server.
3. **Canonical Block IR → LaTeX → PDF:** Treating structured JSON blocks as the source of truth prevents AI agents from breaking LaTeX preambles, guarantees uncluttered layout via vetted templates, and enables instant toggling between Student and Answer Key PDFs.
4. **Tectonic CLI Binary as a Tauri Sidecar (with TeX Live Fallback):** Rather than linking Tectonic as a Rust library (which introduces heavy C/C++ build dependencies like HarfBuzz/ICU and runs TeX in-process), we bundle the official prebuilt `tectonic` CLI binary as a **Tauri sidecar** per platform target triple. This keeps Rust builds fast and pure-Rust, provides true child-process isolation with killable timeouts against malformed/looping TeX, and uses the exact same subprocess runner interface for optional system `lualatex`/`xelatex` fallback.

---

## 2. Technology Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Desktop Shell** | Tauri v2 (Rust) | Small binary footprint, native file dialogs, secure IPC, cross-platform (Windows/macOS/Linux). |
| **Frontend UI** | React 19, TypeScript, Vite, Tailwind CSS | Fast, maintainable component UI with strict typing generated from Rust schemas (`ts-rs` or JSON Schema). |
| **Frontend State** | Zustand | Lightweight store with clean integration for Tauri IPC commands and live MCP update events. |
| **Inline Math Preview** | KaTeX | Sub-millisecond math rendering inside the block editor while typing. |
| **PDF Preview** | PDF.js (`pdfjs-dist`) | Renders the compiled LaTeX PDF directly in the right-hand pane with zoom, page navigation, interactive AcroForm preview (`AnnotationLayer`), and zero external viewer dependencies. |
| **Backend & Core** | Rust (`serde`, `schemars`, `rusqlite`/`sqlx`, `minijinja`) | Single source of truth for validation, JSON Schema generation (for MCP), and deterministic `.tex` emission. |
| **SVG Conversion** | `svg2pdf` (pure Rust) | Converts SVG diagrams into crisp vector PDFs for `\includegraphics` in LaTeX without external Inkscape/rsvg dependencies. |
| **LaTeX Engine** | Tectonic CLI sidecar (primary), `lualatex`/`xelatex` (optional fallback) | Publication-grade STEM math & TikZ typography with zero-config onboarding, pure-Rust builds, and child-process crash/timeout isolation. |
| **MCP Server** | Rust (`rmcp`) | Native MCP `stdio` and local Streamable HTTP server sharing `dmw-core` directly. |
| **Local Database** | SQLite (WAL mode) | ACID transactions, concurrent read/write safety between UI and MCP process, single-file local storage. |

---

## 3. Canonical Data Model (Block IR)

Every worksheet is stored and exchanged as a strongly typed `WorksheetDocument` JSON object. Rust structs derive `Serialize`, `Deserialize`, and `JsonSchema` (`schemars`), which automatically generates both TypeScript types for the UI and tool input schemas for MCP.

### 3.1 Document Envelope

```json
{
  "id": "ws_01J...",
  "revision": 4,
  "created_at": "2026-12-07T13:00:00Z",
  "updated_at": "2026-12-07T13:15:00Z",
  "metadata": {
    "title": "Integration by Parts — Daily Mastery",
    "subtitle": "Calculus II · Practice Set 4",
    "subject": "Mathematics",
    "tags": ["calculus", "integration"],
    "author": "DailyMasteryWorksheet",
    "date": "2026-12-07",
    "show_student_header": true,
    "instructions": "Show all intermediate steps clearly. Box your final answers."
  },
  "layout": {
    "preset": "clean_mastery",
    "paper_size": "a4",
    "font_size_pt": 11,
    "margin_mm": 18,
    "accent_color": "slate_blue",
    "interactive_forms": true,
    "print_grayscale_safe": true
  },
  "blocks": []
}
```

### 3.2 Typed Repeatable Blocks

All blocks share `id: string` (unique within the worksheet) and a discriminated `type` field:

| Block Type | Key Fields | Notes |
| :--- | :--- | :--- |
| `section` | `title`, `description?`, `page_break_before?` | Organizes worksheet into clear parts. |
| `definition` | `term`, `statement`, `intuition?`, `notation?: [{symbol, meaning}]` | Rendered in a clean left-bordered `tcolorbox`. |
| `explanation` | `title`, `body`, `steps?: string[]`, `callout?: {kind: "tip" \| "pitfall", text}` | Structured walkthroughs & worked examples. |
| `question` | `prompt`, `parts?: [{label?, prompt, workspace?}]`, `difficulty?`, `points?`, `workspace?: {kind: "blank" \| "lined" \| "grid" \| "short_answer" \| "none", height_mm?}`, `fillable?` (default `true`) | Auto-numbered; `workspace` renders in Student Mode with interactive PDF AcroForm fields (when enabled) and print-clean visual guides. |
| `answer` | `question_id?`, `final_answer`, `steps?: string[]`, `notes?` | Omitted in Student Mode; placed inline or in Solutions Appendix in Answer Key Mode. |
| `diagram` | `kind: "tikz" \| "svg" \| "image"`, `source`, `caption?`, `alt_text?`, `width_fraction` (`0.2..=1.0`), `alignment` | TikZ compiled inline; SVG converted to vector PDF; images copied into build dir. |

---

## 4. Deterministic LaTeX Compilation Pipeline (`dmw-latex`)

The compiler guarantees that valid Block JSON produces clean, uncluttered, compilable LaTeX—and that any user/agent math or TikZ error is pinpointed to its exact block.

```mermaid
flowchart LR
    IR["WorksheetDocument\n(JSON / Rust Struct)"] --> Validate["1. Schema & Math\nPre-Flight Validator"]
    Validate --> Escape["2. Math-Aware\nLaTeX Escaper"]
    Escape --> Assets["3. Asset Prep\n(SVG → Vector PDF)"]
    Assets --> Codegen["4. Template Codegen\n(minijinja + Source Tags)"]
    Codegen --> TeX["5. Sandboxed TeX Run\n(Tectonic / TeX Live)"]
    TeX --> Parse["6. Log Parser &\nBlock Error Mapper"]
    Parse --> Out["PDF + .tex +\nStructured Diagnostics"]
```

### Pipeline Stages

1. **Schema & Math Pre-Flight Validator:**
   - Checks required fields, unique `block_id`s, valid `question_id` references on `AnswerBlock`s, and balanced math delimiters (`$...$`, `\[...\]`).
   - Rejects forbidden LaTeX primitives (`\write18`, `\openin`, `\openout`, `\immediate`, `\input`, `\include`, `\catcode`) inside text, math, and TikZ fields.
2. **Math-Aware LaTeX Escaper:**
   - Splits text fields into *prose segments* and *math segments* (`$...$`, `\(...\)`, `\[...\]`, `\begin{align*}...\end{align*}`).
   - Escapes LaTeX special characters (`%`, `&`, `_`, `#`, `~`, `^`, `{`, `}`) **only in prose segments**, leaving math segments untouched.
3. **Asset Preparation:**
   - Resolves `image` assets from the worksheet's local asset folder into the isolated build directory.
   - Converts `svg` blocks/files to vector `.pdf` using Rust's `svg2pdf` crate so vector crispness is preserved at any zoom level.
4. **Template Codegen (`minijinja`) & Block Source Mapping:**
   - Selects the curated, print-ready LaTeX preamble for the chosen `preset` (`tcolorbox`, `amsmath`, `amssymb`, `mathtools`, `enumitem`, `geometry`, `fancyhdr`, `lastpage`, `needspace`, `tikz`, `pgfplots`, `hyperref`).
   - Applies export mode transformation:
     - `student`: drops `AnswerBlock`s, wraps the document body in `hyperref`'s `\begin{Form}...\end{Form}` when `interactive_forms` is enabled, renders fillable header fields (`student_name`, `student_date`, `student_class`), and emits `workspace` boxes/lines/grids with interactive `\TextField` AcroForm widgets.
     - `answer_key_inline`: renders each `AnswerBlock` directly after its linked `QuestionBlock` (suppresses empty workspace boxes and form fields).
     - `answer_key_appendix`: moves `AnswerBlock`s into a trailing `\section*{Answer Key}` linked by question number (non-fillable).
   - **Fillable AcroForm & Print-Appropriate Styling Rules:**
     - **Unique Deterministic Field Names:** Every `\TextField` is assigned a stable, unique name derived from `block_id` and part index (e.g., `name=q_03_work`, `name=q_03_b_work`, `name=q_03_final`) so PDF viewers never duplicate values across fields.
     - **Print-Clean Form Aesthetics:** Interactive `\TextField` widgets are configured with `borderwidth=0`, no opaque `backgroundcolor`, and readable dark font sizing (`charsize=10pt`, `multiline=true` for `blank`/`lined` workspaces). Visual structure (clean underlines for header/short-answer fields, subtle light-gray borders or faint ruled lines for workspaces) is drawn natively in LaTeX/TikZ behind or around the field. This ensures PDF viewers display subtle clickable areas on screen while **printing blank or filled copies cleanly without heavy input boxes or ink-wasting fills**.
     - **Print-Safe Typography & Pagination:** Enforces `>= 18mm` margins (`geometry`), ink-conscious grayscale-safe color tokens (dark charcoal/black body text, low-saturation hairline rules, no dark solid fills), `Page X of Y` footers (`fancyhdr` + `lastpage`), and `needspace` guards to prevent orphaned headings or split short prompts.
   - Injects lightweight source-map comments before every block in the emitted `.tex`:
     ```latex
     % @dmw:block_start id=q_03 type=question
     ...
     % @dmw:block_end id=q_03
     ```
5. **Sandboxed TeX Execution (Subprocess Runner):**
   - Computes a SHA-256 hash of `(generated .tex + asset hashes + export_mode)` to reuse cached PDFs when nothing changed.
   - Invokes a unified `TeXRunner` subprocess interface targeting either the bundled **Tectonic CLI sidecar** (default; resolved automatically via Tauri's `externalBin` sidecar path for `dmw-tauri` and adjacent binary path for `dmw-mcp`) or a user-configured local `lualatex`/`xelatex` executable.
   - Runs in an isolated temp directory with:
     - Shell escape strictly disabled (`-Z shell-escape` never passed; `--no-shell-escape` on TeX Live).
     - Hard execution timeout (default `20s`) that kills the child process cleanly if a TeX/TikZ macro enters an infinite loop—ensuring the desktop app and MCP server never hang or crash.
6. **Diagnostic Log Parser:**
   - Parses TeX error lines (`! Undefined control sequence`, `l.142 ...`), maps line `142` to the enclosing `% @dmw:block_start id=...` marker, and returns structured diagnostics to both the UI and MCP clients:
     ```json
     {
       "ok": false,
       "diagnostics": [
         {
           "block_id": "q_03",
           "severity": "error",
           "message": "Undefined control sequence: \\frca",
           "tex_line": 142,
           "hint": "Check LaTeX math syntax in Question block q_03."
         }
       ]
     }
     ```

---

## 5. MCP Server Architecture (`dmw-mcp`)

### 5.1 Transport & Deployment Model

- **Primary (`stdio`):** `dmw-mcp` is compiled as a standalone lightweight Rust binary bundled alongside the Tauri app. MCP hosts (Claude Desktop, Cursor, Antigravity) spawn `dmw-mcp` over `stdio`.
- **Optional (Local HTTP):** The Tauri app can also expose a local-only Streamable HTTP MCP endpoint on `127.0.0.1:<port>` (with a locally generated bearer token) for persistent clients.

### 5.2 Live Sync Between `dmw-mcp` and `dmw-tauri`

Because `dmw-mcp` may run as a separate OS process spawned by an MCP host while `dmw-tauri` is open:
1. Both processes read/write the same SQLite database (`worksheets.db`) configured in **WAL mode** with `busy_timeout = 5000ms`.
2. Every mutating operation checks and increments `revision` (optimistic concurrency control).
3. When `dmw-tauri` is running, it listens on a tiny local IPC socket/named pipe (e.g., Windows Named Pipe `\\.\pipe\dmw-ipc` / Unix domain socket). After `dmw-mcp` commits a change to SQLite, it sends a lightweight `WorksheetUpdated { id, revision }` notification so the desktop UI refreshes and recompiles the PDF preview automatically. If the desktop app isn't running, `dmw-mcp` still works completely standalone.

### 5.3 MCP Tool Surface

| Tool Name | Purpose | Key Parameters |
| :--- | :--- | :--- |
| `list_worksheets` | Discover existing worksheets | `query?`, `subject?`, `tag?`, `limit?` |
| `get_worksheet` | Read full canonical JSON of a worksheet | `worksheet_id` |
| `create_worksheet` | Create a new worksheet with metadata & optional initial blocks | `metadata`, `layout?`, `blocks?` |
| `update_worksheet_metadata` | Update title, instructions, layout preset, paper size | `worksheet_id`, `expected_revision`, `metadata?`, `layout?` |
| `add_block` | Insert a single typed block at an index (or append) | `worksheet_id`, `expected_revision`, `block`, `index?` |
| `add_blocks_batch` | Atomically insert multiple blocks (ideal for full worksheet generation) | `worksheet_id`, `expected_revision`, `blocks[]`, `index?` |
| `update_block` | Patch or replace an existing block by `block_id` | `worksheet_id`, `expected_revision`, `block_id`, `block` |
| `delete_block` | Remove a block by `block_id` | `worksheet_id`, `expected_revision`, `block_id` |
| `reorder_blocks` | Set explicit block ordering | `worksheet_id`, `expected_revision`, `block_ids[]` |
| `validate_worksheet` | Run schema, reference, and math pre-flight checks without compiling | `worksheet_id` |
| `compile_worksheet` | Generate `.tex` and compile PDF; return paths, page count, and diagnostics | `worksheet_id`, `mode` (`student` \| `answer_key_inline` \| `answer_key_appendix`), `interactive_forms?` (default `true` for `student`) |
| `export_worksheet` | Copy compiled PDF and/or `.tex` bundle to a user-specified destination | `worksheet_id`, `mode`, `format` (`pdf` \| `tex` \| `both`), `interactive_forms?`, `output_dir` |

### 5.4 MCP Resources

- `worksheet://list` — Summary list of worksheets (`id`, `title`, `subject`, `updated_at`, `revision`).
- `worksheet://{id}/json` — Canonical JSON document.
- `worksheet://{id}/tex?mode=student` — Generated LaTeX source for inspection.

---

## 6. Frontend Architecture (React + TypeScript)

```mermaid
flowchart LR
    subgraph UI["React Frontend (src/)"]
        Sidebar["Library Sidebar\n(Worksheets, Search, Tags)"]
        Editor["Block Editor Pane\n(DnD List, Typed Block Forms, KaTeX Inline Preview)"]
        Preview["Output Preview Pane\n(PDF.js Canvas / .tex Inspector / Mode Toggle)"]
        Store["Zustand Store\n(Active Worksheet, Compile Status, Diagnostics)"]
    end

    Store <--> Sidebar
    Store <--> Editor
    Store <--> Preview
    Store <--> TauriAPI["Tauri invoke() & listen()"]
```

- **Debounced Auto-Compile:** Editing a block updates the local React state and KaTeX preview immediately (`0ms` lag), persists to SQLite, and triggers a debounced (`600ms`) background LaTeX compile in Rust. In-flight compiles are cancelled if a newer edit arrives.
- **Error Highlighting:** If `compile_worksheet` returns diagnostics with a `block_id`, the editor highlights that specific block with an inline error banner and jump-to-block button.
- **Zero-Clutter Controls:** Layout settings are exposed via clean preset cards (not raw CSS/LaTeX preamble textboxes), keeping the interface fast and uncluttered.

---

## 7. Local Storage & Directory Layout

All user data lives in the OS-standard application data directory (e.g., `%APPDATA%\DailyMasteryWorksheet` on Windows, `~/Library/Application Support/DailyMasteryWorksheet` on macOS, `~/.local/share/DailyMasteryWorksheet` on Linux):

```text
<app_data_dir>/
├── worksheets.db              # SQLite (WAL mode): worksheets, metadata, block JSON, revision history
├── assets/
│   └── <worksheet_id>/        # Local images & SVGs referenced by DiagramBlocks
├── builds/
│   └── <content_hash>/        # Cached .tex, converted .pdf figures, output .pdf, compile.log
└── tectonic-cache/            # Cached TeX packages downloaded by Tectonic (offline reuse)
```

### SQLite Core Schema (Simplified)

```sql
CREATE TABLE worksheets (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    subject     TEXT NOT NULL DEFAULT '',
    tags_json   TEXT NOT NULL DEFAULT '[]',
    revision    INTEGER NOT NULL DEFAULT 1,
    doc_json    TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);

CREATE INDEX idx_worksheets_updated ON worksheets(updated_at DESC);
```

### Mounted Workspace Folder Sync (Planned — Issue #44)

To let educators keep their worksheets in OneDrive, Google Drive, Dropbox, Git, or normal OS folders, the storage layer will support mounting a user-chosen local directory:

```text
<mounted_workspace_dir>/
├── Calculus/
│   ├── Integration/
│   │   ├── integration-by-parts.dmw.json   # Canonical Block IR (source of truth)
│   │   ├── integration-by-parts.tex        # Auto-synced generated LaTeX
│   │   └── integration-by-parts.pdf        # Auto-synced compiled Student PDF
│   └── derivatives.dmw.json
└── unfiled-drill.dmw.json
```

- **1:1 OS Folder Tree:** Nested folders in the sidebar mirror real directories on disk; dragging a worksheet or folder moves the real file set (`.dmw.json` + `.tex` + `.pdf`) or directory together.
- **SQLite as Local Index / Cache:** SQLite continues to provide fast search, revisioning, and concurrent UI/MCP access while syncing bidirectionally with the mounted directory.

---

## 8. Security & Sandboxing

LaTeX is a Turing-complete typesetting language; accepting math or TikZ from AI agents or imported files requires defense-in-depth:

1. **No Shell Escape:** Tectonic and TeX Live invocations strictly forbid `\write18` / shell escape.
2. **Command Denylist:** Pre-flight AST/regex scanner blocks file I/O and macro-catcode escape primitives (`\input`, `\include`, `\openin`, `\openout`, `\read`, `\write`, `\catcode`, `\directlua`).
3. **Isolated Build Directories:** Each compile runs in a dedicated temp directory containing only the generated `.tex` and explicitly validated worksheet assets; path traversal (`..`, absolute paths) in asset references is rejected.
4. **Resource Limits:** Compilation processes are terminated if they exceed the configured timeout (default `20s`).
5. **Local-Only MCP:** Optional HTTP transport binds strictly to `127.0.0.1` and requires a per-install local bearer token.

---

## 9. Proposed Repository Structure

```text
DailyMasteryWorksheet/
├── Cargo.toml                 # Rust workspace root
├── package.json               # Frontend (React/TS/Vite) dependencies
├── docs/
│   ├── PRD.md
│   └── ARCHITECTURE.md
├── crates/
│   ├── dmw-core/              # Canonical Block IR, validation, SQLite repo, IPC sync
│   ├── dmw-latex/             # Math-aware escaper, minijinja templates, SVG→PDF, Tectonic/TeX runner, log parser
│   └── dmw-mcp/               # Standalone MCP server binary (stdio + optional HTTP)
├── src-tauri/                 # Tauri v2 desktop shell, IPC command handlers, app lifecycle
│   └── binaries/              # Target-triple Tectonic sidecar binaries (tectonic-<target-triple>[.exe])
├── .github/workflows/         # Cross-platform CI & release matrix (Windows, macOS, Linux)
└── src/                       # React + TypeScript frontend (editor, KaTeX, PDF.js viewer)
```

---

## 10. Testing & Verification Strategy

1. **Unit Tests (`dmw-core`, `dmw-latex`):**
   - Math-aware escaping edge cases (nested braces, currency `\$`, `%` inside prose vs. comments, `align*` environments).
   - Security denylist tests verifying blocked primitives are rejected.
   - Snapshot tests (`insta`) verifying each block type (`definition`, `explanation`, `question`, `answer`, `diagram`) compiles to exact expected LaTeX across `student`, `answer_key_inline`, and `answer_key_appendix` modes.
2. **Compilation Integration Tests:**
   - End-to-end tests compiling sample STEM worksheets (including TikZ plots and SVG diagrams) with Tectonic and verifying non-empty PDF output and expected page counts.
   - AcroForm verification tests inspecting compiled Student PDFs (e.g., via `lopdf`) to confirm interactive form fields exist with unique deterministic field names, transparent/print-clean appearance flags, and zero form fields in Answer Key exports.
   - Print-readiness checks verifying margins, page numbering, and grayscale visual legibility across A4 and US Letter presets.
   - Intentional-error tests verifying TeX errors map back to the exact `block_id`.
3. **MCP Protocol Tests:**
   - Automated JSON-RPC tests exercising `create_worksheet` → `add_blocks_batch` → `compile_worksheet` → `update_block` (error recovery) → `export_worksheet` over `stdio`.
4. **Frontend Tests:**
   - Component tests for block editors and KaTeX preview, plus smoke E2E tests for the split-pane workflow.
