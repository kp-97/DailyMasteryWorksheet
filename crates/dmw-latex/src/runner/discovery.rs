use std::path::{Path, PathBuf};

use dmw_core::settings::{load_settings, AppSettings, EnginePreference};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TeXEngine {
    Tectonic,
    XeLaTeX,
    LuaLaTeX,
}

impl TeXEngine {
    pub fn name(&self) -> &'static str {
        match self {
            TeXEngine::Tectonic => "tectonic",
            TeXEngine::XeLaTeX => "xelatex",
            TeXEngine::LuaLaTeX => "lualatex",
        }
    }
}

/// Infers the `TeXEngine` variant for a user-supplied custom binary path.
fn infer_engine_for_custom_path(pref: EnginePreference, path: &Path) -> TeXEngine {
    match pref {
        EnginePreference::Tectonic => TeXEngine::Tectonic,
        EnginePreference::XeLaTeX => TeXEngine::XeLaTeX,
        EnginePreference::LuaLaTeX => TeXEngine::LuaLaTeX,
        EnginePreference::Auto => {
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            if name.contains("xelatex") {
                TeXEngine::XeLaTeX
            } else if name.contains("lualatex") {
                TeXEngine::LuaLaTeX
            } else {
                TeXEngine::Tectonic
            }
        }
    }
}

fn discover_tectonic_binary() -> Option<PathBuf> {
    if let Ok(custom) = std::env::var("DMW_TECTONIC_PATH") {
        let p = PathBuf::from(custom);
        if p.is_file() {
            return Some(p);
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            let candidates = [
                "tectonic.exe",
                "tectonic",
                "tectonic-x86_64-pc-windows-msvc.exe",
                "tectonic-aarch64-apple-darwin",
                "tectonic-x86_64-apple-darwin",
                "tectonic-x86_64-unknown-linux-gnu",
            ];
            for name in candidates {
                let p = dir.join(name);
                if p.is_file() {
                    return Some(p);
                }
            }
        }
    }

    find_on_path("tectonic")
}

/// Resolves the best available LaTeX engine binary using the provided `AppSettings`:
/// 1. If `custom_engine_path` is set and points to a file, use it.
/// 2. Otherwise respect `engine_preference`:
///    - `Auto`: Tectonic -> XeLaTeX -> LuaLaTeX
///    - `Tectonic`: only Tectonic
///    - `XeLaTeX`: only `xelatex` on `PATH`
///    - `LuaLaTeX`: only `lualatex` on `PATH`
pub fn discover_tex_engine_with_settings(settings: &AppSettings) -> Option<(TeXEngine, PathBuf)> {
    if let Some(custom_path) = settings
        .custom_engine_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let p = PathBuf::from(custom_path);
        if p.is_file() {
            let engine = infer_engine_for_custom_path(settings.engine_preference, &p);
            return Some((engine, p));
        }
    }

    match settings.engine_preference {
        EnginePreference::Auto => {
            if let Some(p) = discover_tectonic_binary() {
                return Some((TeXEngine::Tectonic, p));
            }
            if let Some(p) = find_on_path("xelatex") {
                return Some((TeXEngine::XeLaTeX, p));
            }
            if let Some(p) = find_on_path("lualatex") {
                return Some((TeXEngine::LuaLaTeX, p));
            }
            None
        }
        EnginePreference::Tectonic => discover_tectonic_binary().map(|p| (TeXEngine::Tectonic, p)),
        EnginePreference::XeLaTeX => find_on_path("xelatex").map(|p| (TeXEngine::XeLaTeX, p)),
        EnginePreference::LuaLaTeX => find_on_path("lualatex").map(|p| (TeXEngine::LuaLaTeX, p)),
    }
}

/// Resolves the best available LaTeX engine binary according to persisted `AppSettings`.
pub fn discover_tex_engine() -> Option<(TeXEngine, PathBuf)> {
    discover_tex_engine_with_settings(&load_settings())
}

fn find_on_path(bin: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let direct = dir.join(bin);
        if direct.is_file() {
            return Some(direct);
        }
        #[cfg(windows)]
        {
            let with_exe = dir.join(format!("{bin}.exe"));
            if with_exe.is_file() {
                return Some(with_exe);
            }
        }
    }
    None
}
