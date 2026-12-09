import { isTauriRuntime } from "../releases";
import type {
  AppInfo,
  AppSettings,
  EngineStatus,
  McpConfigInfo,
  McpServerStatus,
} from "../../types/worksheet";
import { tauriInvoke } from "./invoke";

export async function getAppInfo(): Promise<AppInfo> {
  if (isTauriRuntime()) {
    return tauriInvoke<AppInfo>("get_app_info");
  }
  return {
    version: "0.2.0",
    core_version: "0.2.0",
    latex_version: "0.2.0",
    repository: "kp-97/DailyMasteryWorksheet",
  };
}

let mockSettings: AppSettings = {
  engine_preference: "auto",
  custom_engine_path: null,
  mcp_enabled: true,
  workspace_dir: null,
};

export async function getEngineStatus(): Promise<EngineStatus> {
  if (isTauriRuntime()) {
    return tauriInvoke<EngineStatus>("get_engine_status");
  }
  const custom = mockSettings.custom_engine_path?.trim() || null;
  return {
    available: custom !== null,
    engine_name: custom
      ? mockSettings.engine_preference === "auto"
        ? custom.toLowerCase().includes("xelatex")
          ? "xelatex"
          : custom.toLowerCase().includes("lualatex")
            ? "lualatex"
            : "tectonic"
        : mockSettings.engine_preference
      : null,
    engine_path: custom,
    cache_warm: false,
    builds_dir: "~/.daily-mastery-worksheet/builds",
    tectonic_cache_dir: "~/.daily-mastery-worksheet/tectonic-cache",
  };
}

export async function getAppSettings(): Promise<AppSettings> {
  if (isTauriRuntime()) {
    return tauriInvoke<AppSettings>("get_app_settings");
  }
  return structuredClone(mockSettings);
}

export async function saveAppSettings(
  settings: AppSettings
): Promise<EngineStatus> {
  if (isTauriRuntime()) {
    return tauriInvoke<EngineStatus>("save_app_settings", { settings });
  }
  mockSettings = {
    engine_preference: settings.engine_preference,
    custom_engine_path: settings.custom_engine_path?.trim() || null,
    mcp_enabled: settings.mcp_enabled ?? true,
    workspace_dir: settings.workspace_dir?.trim() || null,
  };
  return getEngineStatus();
}

export async function clearBuildCacheCmd(): Promise<number> {
  if (isTauriRuntime()) {
    return tauriInvoke<number>("clear_build_cache_cmd");
  }
  return 0;
}

export async function getMcpConfigInfo(): Promise<McpConfigInfo> {
  if (isTauriRuntime()) {
    return tauriInvoke<McpConfigInfo>("get_mcp_config_info");
  }
  const binaryPath = "dmw-mcp";
  const dataDir = "~/.daily-mastery-worksheet";
  const config = {
    mcpServers: {
      "daily-mastery-worksheet": {
        command: binaryPath,
        env: {
          DMW_DATA_DIR: dataDir,
        },
      },
    },
  };
  return {
    binary_path: binaryPath,
    data_dir: dataDir,
    claude_desktop_json: JSON.stringify(config, null, 2),
  };
}

let mockMcpEnabled = true;
let mockMcpRunning = false;
let mockMcpToken: string | null = null;
let mockMcpPort = 3847;

export async function getMcpServerStatus(): Promise<McpServerStatus> {
  if (isTauriRuntime()) {
    return tauriInvoke<McpServerStatus>("get_mcp_server_status");
  }
  return {
    mcp_enabled: mockMcpEnabled,
    running: mockMcpRunning,
    external_http: false,
    binary_found: true,
    binary_path: "/usr/local/bin/dmw-mcp",
    endpoint_url: mockMcpRunning ? `http://127.0.0.1:${mockMcpPort}/mcp` : null,
    health_url: mockMcpRunning ? `http://127.0.0.1:${mockMcpPort}/health` : null,
    token: mockMcpRunning ? mockMcpToken : null,
    port: mockMcpPort,
  };
}

export async function startMcpServer(port?: number): Promise<McpServerStatus> {
  if (isTauriRuntime()) {
    return tauriInvoke<McpServerStatus>("start_mcp_server", {
      port: port ?? null,
    });
  }
  mockMcpPort = port ?? 3847;
  mockMcpEnabled = true;
  mockMcpRunning = true;
  mockMcpToken = mockMcpToken ?? "dev-preview-token-1234";
  return getMcpServerStatus();
}

export async function stopMcpServer(): Promise<McpServerStatus> {
  if (isTauriRuntime()) {
    return tauriInvoke<McpServerStatus>("stop_mcp_server");
  }
  mockMcpEnabled = false;
  mockMcpRunning = false;
  mockMcpToken = null;
  return getMcpServerStatus();
}

export async function testMcpConnectionCmd(): Promise<boolean> {
  if (isTauriRuntime()) {
    return tauriInvoke<boolean>("test_mcp_connection_cmd");
  }
  return mockMcpRunning;
}
