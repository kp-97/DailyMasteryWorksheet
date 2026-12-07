//! Deterministic LaTeX generation, AcroForm styling, and PDF compilation runner.

/// Returns the crate version.
pub fn compiler_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compiler_version_matches_core() {
        assert_eq!(compiler_version(), dmw_core::CORE_VERSION);
    }
}
