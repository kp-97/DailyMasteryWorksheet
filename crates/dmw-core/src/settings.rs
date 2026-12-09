use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::paths::app_data_dir;

/// User preference for selecting which LaTeX engine compiles worksheets.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EnginePreference {
    #[default]
    Auto,
    Tectonic,
    #[serde(rename = "xelatex")]
    XeLaTeX,
    #[serde(rename = "lualatex")]
    LuaLaTeX,
}

fn default_true() -> bool {
    true
}

/// Persistent desktop application settings stored at `<app_data_dir>/settings.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AppSettings {
    #[serde(default)]
    pub engine_preference: EnginePreference,
    #[serde(default)]
    pub custom_engine_path: Option<String>,
    /// Master toggle controlling whether AI agents (both stdio and HTTP MCP) are permitted.
    #[serde(default = "default_true")]
    pub mcp_enabled: bool,
    /// Optional custom local workspace folder mounted for 1:1 `.dmw.json`, `.tex`, and `.pdf` sync.
    /// When `None`, defaults to `<app_data_dir>/workspace`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub workspace_dir: Option<String>,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            engine_preference: EnginePreference::Auto,
            custom_engine_path: None,
            mcp_enabled: true,
            workspace_dir: None,
        }
    }
}

impl AppSettings {
    /// Returns a normalized copy where empty or whitespace-only paths are converted to `None`.
    pub fn normalized(&self) -> Self {
        let custom_engine_path = self
            .custom_engine_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned);
        let workspace_dir = self
            .workspace_dir
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToOwned::to_owned);
        Self {
            engine_preference: self.engine_preference,
            custom_engine_path,
            mcp_enabled: self.mcp_enabled,
            workspace_dir,
        }
    }
}

/// Returns the default path to `settings.json` inside `<app_data_dir>`.
pub fn settings_path() -> PathBuf {
    app_data_dir().join("settings.json")
}

/// Loads application settings from `<app_data_dir>/settings.json`,
/// falling back to `AppSettings::default()` if the file is missing or corrupt.
pub fn load_settings() -> AppSettings {
    load_settings_from(&settings_path())
}

/// Loads application settings from a specific path, falling back to
/// `AppSettings::default()` if the file is missing or invalid JSON.
pub fn load_settings_from(path: &Path) -> AppSettings {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return AppSettings::default();
    };
    serde_json::from_str::<AppSettings>(&raw)
        .map(|s| s.normalized())
        .unwrap_or_default()
}

/// Persists application settings as pretty JSON at `<app_data_dir>/settings.json`.
pub fn save_settings(settings: &AppSettings) -> std::io::Result<()> {
    save_settings_to(&settings_path(), settings)
}

/// Persists application settings as pretty JSON at a specific path.
pub fn save_settings_to(path: &Path, settings: &AppSettings) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            std::fs::create_dir_all(parent)?;
        }
    }
    let normalized = settings.normalized();
    let json = serde_json::to_string_pretty(&normalized).map_err(std::io::Error::other)?;
    std::fs::write(path, json)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_preference_serializes_with_expected_names() {
        assert_eq!(
            serde_json::to_string(&EnginePreference::Auto).unwrap(),
            "\"auto\""
        );
        assert_eq!(
            serde_json::to_string(&EnginePreference::Tectonic).unwrap(),
            "\"tectonic\""
        );
        assert_eq!(
            serde_json::to_string(&EnginePreference::XeLaTeX).unwrap(),
            "\"xelatex\""
        );
        assert_eq!(
            serde_json::to_string(&EnginePreference::LuaLaTeX).unwrap(),
            "\"lualatex\""
        );
    }

    #[test]
    fn load_settings_falls_back_to_default_when_missing_or_corrupt() {
        let dir = tempfile::tempdir().expect("tempdir");
        let missing = dir.path().join("settings.json");
        assert_eq!(load_settings_from(&missing), AppSettings::default());

        std::fs::write(&missing, "{ not valid json").expect("write corrupt json");
        assert_eq!(load_settings_from(&missing), AppSettings::default());
    }

    #[test]
    fn save_and_load_settings_round_trip() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("nested").join("settings.json");

        let input = AppSettings {
            engine_preference: EnginePreference::XeLaTeX,
            custom_engine_path: Some("  /usr/local/bin/xelatex  ".to_string()),
            mcp_enabled: false,
            workspace_dir: Some("  /tmp/my-worksheets  ".to_string()),
        };

        save_settings_to(&path, &input).expect("save settings");
        let loaded = load_settings_from(&path);

        assert_eq!(loaded.engine_preference, EnginePreference::XeLaTeX);
        assert_eq!(
            loaded.custom_engine_path.as_deref(),
            Some("/usr/local/bin/xelatex")
        );
        assert!(!loaded.mcp_enabled);
        assert_eq!(loaded.workspace_dir.as_deref(), Some("/tmp/my-worksheets"));
    }

    #[test]
    fn whitespace_custom_path_is_normalized_to_none() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("settings.json");

        let input = AppSettings {
            engine_preference: EnginePreference::LuaLaTeX,
            custom_engine_path: Some("   ".to_string()),
            mcp_enabled: true,
            workspace_dir: Some("   ".to_string()),
        };

        save_settings_to(&path, &input).expect("save settings");
        let loaded = load_settings_from(&path);

        assert_eq!(loaded.engine_preference, EnginePreference::LuaLaTeX);
        assert_eq!(loaded.custom_engine_path, None);
        assert_eq!(loaded.workspace_dir, None);
    }
}
