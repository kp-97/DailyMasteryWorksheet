use std::path::Path;

use dmw_core::paths::builds_dir;
use sha2::{Digest, Sha256};

/// Removes all cached build subdirectories inside `builds_dir()` and returns
/// the number of cached builds cleared.
pub fn clear_build_cache() -> Result<usize, std::io::Error> {
    clear_build_cache_in(&builds_dir())
}

pub(super) fn clear_build_cache_in(dir: &Path) -> Result<usize, std::io::Error> {
    if !dir.exists() {
        return Ok(0);
    }
    let mut cleared = 0;
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.is_dir() {
            std::fs::remove_dir_all(&path)?;
            cleared += 1;
        }
    }
    Ok(cleared)
}

pub(super) fn compute_content_hash(tex_source: &str, assets_fingerprint: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(tex_source.as_bytes());
    if !assets_fingerprint.is_empty() {
        hasher.update(b"\n--assets--\n");
        hasher.update(assets_fingerprint.as_bytes());
    }
    let digest = hasher.finalize();
    digest.iter().map(|b| format!("{b:02x}")).collect()
}
