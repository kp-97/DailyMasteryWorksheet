//! Standalone MCP server binary for DailyMasteryWorksheet.

fn main() {
    println!(
        "dmw-mcp v{} (core v{}, latex v{})",
        env!("CARGO_PKG_VERSION"),
        dmw_core::CORE_VERSION,
        dmw_latex::compiler_version()
    );
}
