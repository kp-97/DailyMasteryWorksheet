//! Standalone MCP stdio server binary for DailyMasteryWorksheet.

mod server;

use std::io;
use std::process::ExitCode;

use dmw_core::paths::default_db_path;
use dmw_core::storage::WorksheetRepository;

use crate::server::McpServer;

fn main() -> ExitCode {
    let db_path = default_db_path();
    let repo = match WorksheetRepository::open(&db_path) {
        Ok(r) => r,
        Err(err) => {
            eprintln!(
                "dmw-mcp: failed to open worksheet database at '{}': {err}",
                db_path.display()
            );
            return ExitCode::FAILURE;
        }
    };

    let mcp = McpServer::new(repo);
    let stdin = io::stdin();
    let stdout = io::stdout();

    if let Err(err) = mcp.run_stdio(stdin.lock(), stdout.lock()) {
        eprintln!("dmw-mcp: stdio loop error: {err}");
        return ExitCode::FAILURE;
    }

    ExitCode::SUCCESS
}
