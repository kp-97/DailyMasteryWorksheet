//! Core domain models, validation, and storage for DailyMasteryWorksheet.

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
