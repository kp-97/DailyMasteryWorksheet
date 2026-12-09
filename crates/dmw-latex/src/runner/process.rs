use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use dmw_core::paths::tectonic_cache_dir;

use super::discovery::TeXEngine;

pub(super) const DEFAULT_WARM_TIMEOUT_SECS: u64 = 30;
pub(super) const DEFAULT_COLD_WARMUP_TIMEOUT_SECS: u64 = 180;

pub(super) fn run_tex_subprocess(
    engine: TeXEngine,
    bin_path: &Path,
    work_dir: &Path,
    tex_file: &Path,
    timeout_secs: u64,
) -> Result<(bool, String), String> {
    let mut cmd = Command::new(bin_path);
    cmd.current_dir(work_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    match engine {
        TeXEngine::Tectonic => {
            let cache_dir = tectonic_cache_dir();
            let _ = std::fs::create_dir_all(&cache_dir);
            cmd.env("TECTONIC_CACHE_DIR", &cache_dir);
            cmd.arg("-X")
                .arg("compile")
                .arg("--untrusted")
                .arg("--keep-logs")
                .arg("--outdir")
                .arg(work_dir)
                .arg(tex_file);
        }
        TeXEngine::XeLaTeX | TeXEngine::LuaLaTeX => {
            cmd.arg("--no-shell-escape")
                .arg("-interaction=nonstopmode")
                .arg("-halt-on-error")
                .arg(format!("-output-directory={}", work_dir.display()))
                .arg(tex_file);
        }
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn {}: {e}", engine.name()))?;

    // Drain stdout and stderr concurrently to avoid OS pipe buffer deadlocks
    // (especially on Windows where pipe buffers are small and Tectonic logs verbose output).
    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();
    let stdout_handle = std::thread::spawn(move || {
        use std::io::Read;
        let mut buf = Vec::new();
        if let Some(mut s) = stdout_pipe {
            let _ = s.read_to_end(&mut buf);
        }
        buf
    });
    let stderr_handle = std::thread::spawn(move || {
        use std::io::Read;
        let mut buf = Vec::new();
        if let Some(mut s) = stderr_pipe {
            let _ = s.read_to_end(&mut buf);
        }
        buf
    });

    let start = Instant::now();
    let timeout = Duration::from_secs(timeout_secs);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let stdout_bytes = stdout_handle.join().unwrap_or_default();
                let stderr_bytes = stderr_handle.join().unwrap_or_default();
                let tex_log_path = tex_file.with_extension("log");
                let tex_log = std::fs::read_to_string(&tex_log_path).unwrap_or_default();
                let combined = format!(
                    "{}\n{}\n{}",
                    String::from_utf8_lossy(&stdout_bytes),
                    String::from_utf8_lossy(&stderr_bytes),
                    tex_log
                );
                return Ok((status.success(), combined));
            }
            Ok(None) => {
                if start.elapsed() >= timeout {
                    let _ = child.kill();
                    let _ = child.wait();
                    let _ = stdout_handle.join();
                    let _ = stderr_handle.join();
                    return Err(format!(
                        "LaTeX compilation timed out after {timeout_secs}s and was terminated."
                    ));
                }
                std::thread::sleep(Duration::from_millis(50));
            }
            Err(e) => return Err(format!("Error waiting for TeX process: {e}")),
        }
    }
}
