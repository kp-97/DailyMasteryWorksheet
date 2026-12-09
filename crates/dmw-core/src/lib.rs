//! Core domain models, validation, and SQLite WAL storage for DailyMasteryWorksheet.

pub mod assets;
pub mod paths;
pub mod schema;
pub mod settings;
pub mod storage;
pub mod validate;

/// Application version shared across desktop and MCP binaries.
pub const CORE_VERSION: &str = env!("CARGO_PKG_VERSION");

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn core_version_is_non_empty() {
        assert!(!CORE_VERSION.is_empty());
    }
}
