use dmw_core::paths::{builds_dir, tectonic_cache_dir};
use dmw_core::settings::{load_settings, save_settings, AppSettings};
use dmw_latex::runner::{clear_build_cache, discover_tex_engine};

use crate::models::{AppInfo, EngineStatus};

#[tauri::command]
pub(crate) fn get_app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        core_version: dmw_core::CORE_VERSION.to_string(),
        latex_version: dmw_latex::compiler_version().to_string(),
        repository: "kp-97/DailyMasteryWorksheet".to_string(),
    }
}

#[tauri::command]
pub(crate) fn get_engine_status() -> EngineStatus {
    let cache_dir = tectonic_cache_dir();
    let cache_warm = std::fs::read_dir(&cache_dir)
        .map(|mut entries| entries.next().is_some())
        .unwrap_or(false);
    let builds_dir_str = builds_dir().to_string_lossy().to_string();
    let tectonic_cache_dir_str = cache_dir.to_string_lossy().to_string();

    match discover_tex_engine() {
        Some((engine, path)) => EngineStatus {
            available: true,
            engine_name: Some(engine.name().to_string()),
            engine_path: Some(path.to_string_lossy().to_string()),
            cache_warm,
            builds_dir: builds_dir_str,
            tectonic_cache_dir: tectonic_cache_dir_str,
        },
        None => EngineStatus {
            available: false,
            engine_name: None,
            engine_path: None,
            cache_warm,
            builds_dir: builds_dir_str,
            tectonic_cache_dir: tectonic_cache_dir_str,
        },
    }
}

#[tauri::command]
pub(crate) fn get_app_settings() -> AppSettings {
    load_settings()
}

#[tauri::command]
pub(crate) fn save_app_settings(settings: AppSettings) -> Result<EngineStatus, String> {
    save_settings(&settings).map_err(|e| format!("Failed to save settings: {e}"))?;
    Ok(get_engine_status())
}

#[tauri::command]
pub(crate) fn clear_build_cache_cmd() -> Result<usize, String> {
    clear_build_cache().map_err(|e| format!("Failed to clear build cache: {e}"))
}
