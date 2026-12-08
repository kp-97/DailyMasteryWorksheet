use dmw_latex::runner::CompileResult;
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct AppInfo {
    pub version: String,
    pub core_version: String,
    pub latex_version: String,
    pub repository: String,
}

#[derive(Debug, Serialize)]
pub struct EngineStatus {
    pub available: bool,
    pub engine_name: Option<String>,
    pub engine_path: Option<String>,
    pub cache_warm: bool,
    pub builds_dir: String,
    pub tectonic_cache_dir: String,
}

#[derive(Debug, Serialize)]
pub struct McpConfigInfo {
    pub binary_path: String,
    pub data_dir: String,
    pub claude_desktop_json: String,
}

#[derive(Debug, Serialize)]
pub struct McpServerStatus {
    /// Master persisted switch controlling BOTH stdio and HTTP MCP access.
    pub mcp_enabled: bool,
    /// True if the local HTTP MCP endpoint is currently running (managed or external).
    pub running: bool,
    /// True if an external HTTP MCP server is already responding on `port`.
    pub external_http: bool,
    pub binary_found: bool,
    pub binary_path: String,
    pub endpoint_url: Option<String>,
    pub health_url: Option<String>,
    pub token: Option<String>,
    pub port: u16,
}

#[derive(Debug, Serialize)]
pub struct CompiledPreview {
    pub result: CompileResult,
    pub pdf_base64: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct ExportBothResult {
    pub student_pdf_path: String,
    pub answer_key_pdf_path: String,
}
