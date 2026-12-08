use std::io::{Read as _, Write as _};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use dmw_core::paths::app_data_dir;
use dmw_core::settings::{load_settings, save_settings};

use crate::models::{McpConfigInfo, McpServerStatus};

pub(crate) const DEFAULT_MCP_HTTP_PORT: u16 = 3847;

pub(crate) fn check_http_health(port: u16) -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));
    let req =
        format!("GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 256];
    let Ok(n) = stream.read(&mut buf) else {
        return false;
    };
    let resp = String::from_utf8_lossy(&buf[..n]);
    resp.contains("200 OK") && resp.contains("dmw-mcp")
}

pub(crate) struct RunningMcpServer {
    child: Child,
    port: u16,
    token: String,
}

#[derive(Default)]
pub(crate) struct McpServerState(pub(crate) Mutex<Option<RunningMcpServer>>);

impl McpServerState {
    pub(crate) fn stop_locked(guard: &mut Option<RunningMcpServer>) {
        if let Some(mut srv) = guard.take() {
            let _ = srv.child.kill();
            let _ = srv.child.wait();
        }
    }

    fn status_from_guard(guard: &mut Option<RunningMcpServer>) -> McpServerStatus {
        let mcp_enabled = load_settings().mcp_enabled;
        let binary_path_buf = resolve_mcp_binary_path();
        let binary_found = binary_path_buf.is_file();
        let binary_path = binary_path_buf.to_string_lossy().to_string();

        // Check if a previously spawned child exited unexpectedly
        if let Some(srv) = guard.as_mut() {
            match srv.child.try_wait() {
                Ok(Some(_)) | Err(_) => {
                    *guard = None;
                }
                Ok(None) => {}
            }
        }

        if let Some(srv) = guard.as_ref() {
            McpServerStatus {
                mcp_enabled,
                running: true,
                external_http: false,
                binary_found,
                binary_path,
                endpoint_url: Some(format!("http://127.0.0.1:{}/mcp", srv.port)),
                health_url: Some(format!("http://127.0.0.1:{}/health", srv.port)),
                token: Some(srv.token.clone()),
                port: srv.port,
            }
        } else {
            let external_http = check_http_health(DEFAULT_MCP_HTTP_PORT);
            McpServerStatus {
                mcp_enabled,
                running: external_http,
                external_http,
                binary_found,
                binary_path,
                endpoint_url: if external_http {
                    Some(format!("http://127.0.0.1:{DEFAULT_MCP_HTTP_PORT}/mcp"))
                } else {
                    None
                },
                health_url: if external_http {
                    Some(format!("http://127.0.0.1:{DEFAULT_MCP_HTTP_PORT}/health"))
                } else {
                    None
                },
                token: None,
                port: DEFAULT_MCP_HTTP_PORT,
            }
        }
    }
}

pub(crate) fn resolve_mcp_binary_path() -> PathBuf {
    let bin_name = if cfg!(windows) {
        "dmw-mcp.exe"
    } else {
        "dmw-mcp"
    };

    let profiles: [&str; 2] = if cfg!(debug_assertions) {
        ["debug", "release"]
    } else {
        ["release", "debug"]
    };

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let sibling = exe_dir.join(bin_name);
            if sibling.is_file() {
                return sibling;
            }
            // Check workspace target/{debug,release} by walking ancestors from exe_dir
            for ancestor in exe_dir.ancestors() {
                for profile in profiles {
                    let candidate = ancestor.join("target").join(profile).join(bin_name);
                    if candidate.is_file() {
                        return candidate;
                    }
                }
            }
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors() {
            for profile in profiles {
                let candidate = ancestor.join("target").join(profile).join(bin_name);
                if candidate.is_file() {
                    return candidate;
                }
            }
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            return exe_dir.join(bin_name);
        }
    }

    PathBuf::from(bin_name)
}

#[tauri::command]
pub(crate) fn get_mcp_config_info() -> McpConfigInfo {
    let binary_path = resolve_mcp_binary_path().to_string_lossy().to_string();
    let data_dir = app_data_dir().to_string_lossy().to_string();

    let snippet = serde_json::json!({
        "mcpServers": {
            "daily-mastery-worksheet": {
                "command": binary_path,
                "env": {
                    "DMW_DATA_DIR": data_dir
                }
            }
        }
    });

    let claude_desktop_json =
        serde_json::to_string_pretty(&snippet).unwrap_or_else(|_| "{}".to_string());

    McpConfigInfo {
        binary_path,
        data_dir,
        claude_desktop_json,
    }
}

#[tauri::command]
pub(crate) fn get_mcp_server_status(
    state: tauri::State<'_, McpServerState>,
) -> Result<McpServerStatus, String> {
    let mut guard = state
        .0
        .lock()
        .map_err(|_| "MCP server state lock poisoned".to_string())?;
    Ok(McpServerState::status_from_guard(&mut guard))
}

#[tauri::command]
pub(crate) fn start_mcp_server(
    state: tauri::State<'_, McpServerState>,
    port: Option<u16>,
) -> Result<McpServerStatus, String> {
    // Persist master MCP access enabled = true (allows both stdio and HTTP)
    let mut settings = load_settings();
    if !settings.mcp_enabled {
        settings.mcp_enabled = true;
        save_settings(&settings).map_err(|e| format!("Failed to save MCP setting: {e}"))?;
    }

    let mut guard = state
        .0
        .lock()
        .map_err(|_| "MCP server state lock poisoned".to_string())?;

    // If HTTP server is already running (managed or external), return synced status
    let current = McpServerState::status_from_guard(&mut guard);
    if current.running {
        return Ok(current);
    }

    let binary_path = resolve_mcp_binary_path();
    if !binary_path.is_file() {
        // stdio is enabled in settings, return status so UI reflects binary missing cleanly
        return Ok(McpServerState::status_from_guard(&mut guard));
    }

    let port = port.unwrap_or(DEFAULT_MCP_HTTP_PORT);
    let token = uuid::Uuid::new_v4().to_string();
    let data_dir = app_data_dir();

    let mut cmd = Command::new(&binary_path);
    cmd.arg("--http")
        .arg(port.to_string())
        .arg("--token")
        .arg(&token)
        .env("DMW_DATA_DIR", &data_dir)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start dmw-mcp server: {e}"))?;

    // Briefly wait to verify the process did not immediately exit (e.g. port in use)
    std::thread::sleep(Duration::from_millis(180));
    match child.try_wait() {
        Ok(Some(status)) => {
            return Err(format!(
                "dmw-mcp exited immediately with status {status}. Port {port} may already be in use."
            ));
        }
        Ok(None) => {}
        Err(e) => {
            let _ = child.kill();
            return Err(format!("Failed to check dmw-mcp status: {e}"));
        }
    }

    *guard = Some(RunningMcpServer { child, port, token });
    Ok(McpServerState::status_from_guard(&mut guard))
}

#[tauri::command]
pub(crate) fn stop_mcp_server(
    state: tauri::State<'_, McpServerState>,
) -> Result<McpServerStatus, String> {
    // Persist master MCP access enabled = false (blocks BOTH stdio and HTTP)
    let mut settings = load_settings();
    if settings.mcp_enabled {
        settings.mcp_enabled = false;
        save_settings(&settings).map_err(|e| format!("Failed to save MCP setting: {e}"))?;
    }

    let mut guard = state
        .0
        .lock()
        .map_err(|_| "MCP server state lock poisoned".to_string())?;
    McpServerState::stop_locked(&mut guard);
    Ok(McpServerState::status_from_guard(&mut guard))
}

#[tauri::command]
pub(crate) fn test_mcp_connection_cmd(
    state: tauri::State<'_, McpServerState>,
) -> Result<bool, String> {
    let port = {
        let guard = state
            .0
            .lock()
            .map_err(|_| "MCP server state lock poisoned".to_string())?;
        guard
            .as_ref()
            .map(|s| s.port)
            .unwrap_or(DEFAULT_MCP_HTTP_PORT)
    };
    Ok(check_http_health(port))
}
