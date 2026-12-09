use std::path::PathBuf;

/// Returns the standard OS application data directory for DailyMasteryWorksheet,
/// overridable via `DMW_DATA_DIR` for tests or portable installs.
pub fn app_data_dir() -> PathBuf {
    if let Ok(custom) = std::env::var("DMW_DATA_DIR") {
        if !custom.trim().is_empty() {
            return PathBuf::from(custom);
        }
    }
    dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("DailyMasteryWorksheet")
}

pub fn default_db_path() -> PathBuf {
    app_data_dir().join("worksheets.db")
}

/// Returns the default mounted workspace directory (`<app_data_dir>/workspace`).
pub fn default_workspace_dir() -> PathBuf {
    app_data_dir().join("workspace")
}

pub fn builds_dir() -> PathBuf {
    app_data_dir().join("builds")
}

pub fn assets_dir() -> PathBuf {
    app_data_dir().join("assets")
}

/// Returns the asset directory for a specific worksheet (`<app_data_dir>/assets/<worksheet_id>`).
pub fn worksheet_assets_dir(worksheet_id: &str) -> PathBuf {
    assets_dir().join(worksheet_id)
}

pub fn tectonic_cache_dir() -> PathBuf {
    app_data_dir().join("tectonic-cache")
}
