export type LayoutPreset = "clean_mastery" | "compact_drill" | "exam_sheet";
export type PaperSize = "a4" | "letter";
export type ExportMode = "student" | "answer_key_inline" | "answer_key_appendix";
export type CalloutKind = "tip" | "pitfall";
export type Difficulty = "foundational" | "standard" | "challenge";
export type WorkspaceKind = "blank" | "lined" | "grid" | "short_answer" | "none";
export type DiagramKind = "tikz" | "svg" | "image";
export type DiagramPlacement = "above" | "below" | "beside";

export interface EmbeddedDiagram {
  kind: DiagramKind;
  source: string;
  placement: DiagramPlacement;
  width_fraction: number;
  caption?: string | null;
  alt_text?: string | null;
}
export type Alignment = "center" | "left" | "right";
export type DiagnosticSeverity = "error" | "warning";
export type EnginePreference = "auto" | "tectonic" | "xelatex" | "lualatex";

export interface AppSettings {
  engine_preference: EnginePreference;
  custom_engine_path: string | null;
  mcp_enabled?: boolean;
  workspace_dir?: string | null;
}

export interface WorksheetMetadata {
  title: string;
  subtitle?: string | null;
  subject: string;
  tags: string[];
  author?: string | null;
  date?: string | null;
  show_student_header: boolean;
  duration?: string | null;
  instructions?: string | null;
  header_left?: string | null;
  header_center?: string | null;
  header_right?: string | null;
  footer_left?: string | null;
  footer_center?: string | null;
  footer_right?: string | null;
}

export interface StudentHeaderField {
  id: string;
  label: string;
  enabled: boolean;
}

export interface LayoutConfig {
  preset: LayoutPreset;
  paper_size: PaperSize;
  font_size_pt: number;
  margin_mm: number;
  accent_color: string;
  interactive_forms: boolean;
  print_grayscale_safe: boolean;
  page_number_alignment?: Alignment;
  student_header_fields?: StudentHeaderField[];
  answer_parts_new_line_educator?: boolean;
  answer_parts_new_line_answers?: boolean;
}

export interface SectionBlock {
  type: "section";
  id: string;
  title: string;
  description?: string | null;
  page_break_before: boolean;
  diagrams?: EmbeddedDiagram[];
}

export interface NotationItem {
  symbol: string;
  meaning: string;
}

export interface DefinitionBlock {
  type: "definition";
  id: string;
  term: string;
  statement: string;
  intuition?: string | null;
  notation: NotationItem[];
  page_break_before?: boolean;
  diagrams?: EmbeddedDiagram[];
}

export interface Callout {
  kind: CalloutKind;
  text: string;
}

export interface ExplanationBlock {
  type: "explanation";
  id: string;
  title: string;
  body: string;
  steps: string[];
  callout?: Callout | null;
  page_break_before?: boolean;
  diagrams?: EmbeddedDiagram[];
}

export interface WorkspaceConfig {
  kind: WorkspaceKind;
  height_mm?: number | null;
  lines?: number | null;
}

export interface QuestionPart {
  label?: string | null;
  prompt: string;
  workspace?: WorkspaceConfig | null;
}

export interface QuestionBlock {
  type: "question";
  id: string;
  prompt: string;
  parts: QuestionPart[];
  difficulty?: Difficulty | null;
  points?: number | null;
  workspace?: WorkspaceConfig | null;
  fillable: boolean;
  page_break_before?: boolean;
  diagrams?: EmbeddedDiagram[];
}

export interface AnswerBlock {
  type: "answer";
  id: string;
  question_id?: string | null;
  final_answer: string;
  steps: string[];
  notes?: string | null;
  page_break_before?: boolean;
  diagrams?: EmbeddedDiagram[];
}

export interface DiagramBlock {
  type: "diagram";
  id: string;
  kind: DiagramKind;
  source: string;
  caption?: string | null;
  alt_text?: string | null;
  width_fraction: number;
  alignment: Alignment;
  page_break_before?: boolean;
}

export type Block =
  | SectionBlock
  | DefinitionBlock
  | ExplanationBlock
  | QuestionBlock
  | AnswerBlock
  | DiagramBlock;

export type BlockType = Block["type"];

export interface WorksheetDocument {
  id: string;
  revision: number;
  created_at: string;
  updated_at: string;
  metadata: WorksheetMetadata;
  layout: LayoutConfig;
  blocks: Block[];
}

export interface LibraryBlock {
  id: string;
  title: string;
  subject: string;
  tags: string[];
  block_type: BlockType;
  block: Block;
  source_worksheet_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Folder {
  id: string;
  name: string;
  parent_id?: string | null;
  created_at: string;
}

export interface WorksheetSummary {
  id: string;
  title: string;
  subject: string;
  tags: string[];
  revision: number;
  block_count: number;
  updated_at: string;
  folder_id?: string | null;
}

export interface Diagnostic {
  block_id?: string | null;
  severity: DiagnosticSeverity;
  message: string;
  tex_line?: number | null;
  hint?: string | null;
}

export interface CompileResult {
  ok: boolean;
  tex_path: string | null;
  pdf_path: string | null;
  tex_source: string;
  page_count: number | null;
  acroform_field_count: number;
  engine_used: string | null;
  cached: boolean;
  diagnostics: Diagnostic[];
}

export interface CompiledPreview {
  result: CompileResult;
  pdf_base64: string | null;
}

export interface EngineStatus {
  available: boolean;
  engine_name: string | null;
  engine_path: string | null;
  cache_warm: boolean;
  builds_dir: string;
  tectonic_cache_dir: string;
}

export interface McpConfigInfo {
  binary_path: string;
  data_dir: string;
  claude_desktop_json: string;
}

export interface McpServerStatus {
  mcp_enabled: boolean;
  running: boolean;
  external_http: boolean;
  binary_found: boolean;
  binary_path: string;
  endpoint_url: string | null;
  health_url: string | null;
  token: string | null;
  port: number;
}

export interface AppInfo {
  version: string;
  core_version: string;
  latex_version: string;
  repository: string;
}

export interface ExportBothResult {
  student_pdf_path: string;
  answer_key_pdf_path: string;
}

export interface WorkspaceInfo {
  workspace_dir: string;
  default_workspace_dir: string;
  is_custom: boolean;
}

export interface WorkspaceSyncReport {
  workspace_dir: string;
  added_folders: number;
  removed_folders: number;
  added_worksheets: number;
  updated_worksheets: number;
  moved_worksheets: number;
  removed_worksheets: number;
  exported_worksheets: number;
}
