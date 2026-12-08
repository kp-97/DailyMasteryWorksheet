import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Power,
  Radio,
  Terminal,
  X,
} from "lucide-react";
import {
  getMcpConfigInfo,
  getMcpServerStatus,
  startMcpServer,
  stopMcpServer,
  testMcpConnectionCmd,
} from "../lib/api";
import type { McpConfigInfo, McpServerStatus } from "../types/worksheet";

const SAMPLE_PROMPT =
  "Create a 20-minute Calculus worksheet on Chain Rule with 1 concise definition, 1 worked example, and 4 progressively harder fillable questions with a complete answer key.";

type ClientTab = "claude" | "cursor" | "generic";

interface McpSetupModalProps {
  open: boolean;
  onClose: () => void;
  onStatusChange?: (status: McpServerStatus) => void;
}

export function McpSetupModal({
  open,
  onClose,
  onStatusChange,
}: McpSetupModalProps) {
  const [info, setInfo] = useState<McpConfigInfo | null>(null);
  const [status, setStatus] = useState<McpServerStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ClientTab>("claude");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [healthState, setHealthState] = useState<
    "idle" | "checking" | "ok" | "fail"
  >("idle");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    setHealthState("idle");
    void Promise.all([getMcpConfigInfo(), getMcpServerStatus()])
      .then(([cfg, srv]) => {
        if (!active) return;
        setInfo(cfg);
        setStatus(srv);
        onStatusChange?.(srv);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to inspect MCP status."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // Poll every 3s while modal is open so status stays synced with real process/port state
    const interval = window.setInterval(() => {
      void getMcpServerStatus()
        .then((srv) => {
          if (!active) return;
          setStatus(srv);
          onStatusChange?.(srv);
        })
        .catch(() => {
          // Ignore transient polling failures
        });
    }, 3000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [open, onStatusChange]);

  const httpConfigJson = useMemo(() => {
    const url = status?.endpoint_url ?? "http://127.0.0.1:3847/mcp";
    const token = status?.token ?? "<turn-on-server-to-generate-token>";
    return JSON.stringify(
      {
        mcpServers: {
          "daily-mastery-worksheet": {
            url,
            headers: {
              Authorization: `Bearer ${token}`,
            },
          },
        },
      },
      null,
      2
    );
  }, [status]);

  if (!open) return null;

  async function copyText(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  async function handleToggleServer() {
    if (!status || toggling) return;
    setToggling(true);
    setError(null);
    setHealthState("idle");
    try {
      const next = status.mcp_enabled
        ? await stopMcpServer()
        : await startMcpServer();
      setStatus(next);
      onStatusChange?.(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to toggle MCP access."
      );
    } finally {
      setToggling(false);
    }
  }

  async function handleTestConnection() {
    setHealthState("checking");
    try {
      const ok = await testMcpConnectionCmd();
      setHealthState(ok ? "ok" : "fail");
    } catch {
      setHealthState("fail");
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              AI Agent &amp; MCP Server
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close MCP dialog"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs text-slate-700">
          {loading || !info || !status ? (
            <div className="flex items-center justify-center gap-2 py-8 text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking local MCP server...
            </div>
          ) : (
            <>
              {/* On/Off Master AI Agent Access Control Card */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`inline-flex h-2.5 w-2.5 rounded-full ${
                        status.mcp_enabled
                          ? "bg-emerald-500 ring-4 ring-emerald-500/20"
                          : "bg-slate-300"
                      }`}
                    />
                    <div>
                      <div className="flex items-center gap-2 font-semibold text-slate-900">
                        <span>AI Agent Access (MCP)</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            status.mcp_enabled
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-slate-200 text-slate-600"
                          }`}
                        >
                          {status.mcp_enabled
                            ? status.running
                              ? status.external_http
                                ? "On · External HTTP"
                                : "On · HTTP + stdio"
                              : "On · stdio Ready"
                            : "Off"}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {status.mcp_enabled
                          ? status.running
                            ? `Active for both stdio agents and Local HTTP (127.0.0.1:${status.port}).`
                            : "Active for stdio agents (Claude Desktop, Antigravity). Local HTTP server starts when toggled On."
                          : "Paused — both stdio and Local HTTP agent tool/resource calls are blocked until turned On."}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={status.mcp_enabled}
                    disabled={toggling}
                    onClick={() => void handleToggleServer()}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium shadow-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      status.mcp_enabled
                        ? "bg-rose-600 text-white hover:bg-rose-700"
                        : "bg-slate-900 text-white hover:bg-slate-800"
                    }`}
                  >
                    {toggling ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Power className="h-3.5 w-3.5" />
                    )}
                    {status.mcp_enabled ? "Turn Off" : "Turn On"}
                  </button>
                </div>

                {!status.binary_found && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <div>
                      <strong>dmw-mcp binary not found yet.</strong> In dev mode,
                      build it once with{" "}
                      <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                        cargo build --release -p dmw-mcp
                      </code>
                      , then reopen this dialog.
                    </div>
                  </div>
                )}

                {error && (
                  <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-800">
                    {error}
                  </div>
                )}

                {status.running && status.endpoint_url && (
                  <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Endpoint URL
                        </div>
                        <div className="mt-1 flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800">
                          <span className="truncate flex-1">
                            {status.endpoint_url}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(status.endpoint_url!, "url")
                            }
                            className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            title="Copy endpoint URL"
                          >
                            {copiedKey === "url" ? (
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          Bearer Token
                        </div>
                        {status.token ? (
                          <div className="mt-1 flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-800">
                            <span className="truncate flex-1">
                              {status.token}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(status.token!, "token")
                              }
                              className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              title="Copy bearer token"
                            >
                              {copiedKey === "token" ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        ) : (
                          <div className="mt-1 rounded border border-slate-200 bg-slate-100/70 px-2 py-1 text-[11px] text-slate-500">
                            Managed by external process
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <button
                        type="button"
                        onClick={() => void handleTestConnection()}
                        disabled={healthState === "checking"}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Radio className="h-3.5 w-3.5 text-slate-500" />
                        {healthState === "checking"
                          ? "Testing..."
                          : "Test Connection"}
                      </button>

                      {healthState === "ok" && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Server healthy &amp; reachable
                        </span>
                      )}
                      {healthState === "fail" && (
                        <span className="text-[11px] font-medium text-rose-700">
                          Could not reach health endpoint
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Step-by-Step Client Setup Guide */}
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    How to Connect Your AI Agent
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
                    {(
                      [
                        { id: "claude", label: "Claude Desktop" },
                        { id: "cursor", label: "Cursor" },
                        { id: "generic", label: "Antigravity / Other" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`rounded-md px-2.5 py-1 font-medium transition ${
                          activeTab === tab.id
                            ? "bg-white text-slate-900 shadow-2xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {activeTab === "claude" && (
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
                    <ol className="list-decimal space-y-1.5 pl-4 text-slate-600">
                      <li>
                        Open <strong>Claude Desktop</strong> →{" "}
                        <strong>Settings</strong> → <strong>Developer</strong> →{" "}
                        <strong>Edit Config</strong> (opens{" "}
                        <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                          %APPDATA%\Claude\claude_desktop_config.json
                        </code>{" "}
                        on Windows or{" "}
                        <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                          ~/Library/Application Support/Claude/claude_desktop_config.json
                        </code>{" "}
                        on macOS).
                      </li>
                      <li>
                        Paste the <strong>stdio</strong> config below into that
                        file and save. (Claude Desktop launches{" "}
                        <code className="font-mono text-[10px]">dmw-mcp</code>{" "}
                        automatically while AI Agent Access is On.)
                      </li>
                      <li>
                        <strong>Quit and reopen Claude Desktop</strong>. You will
                        see the DailyMasteryWorksheet tools ready to use, and
                        changes will appear live in this app within ~3 seconds.
                      </li>
                    </ol>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-700">
                          <Terminal className="h-3 w-3" />
                          stdio Config JSON
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(info.claude_desktop_json, "claude")
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {copiedKey === "claude" ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy JSON
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="max-h-36 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                        {info.claude_desktop_json}
                      </pre>
                    </div>
                  </div>
                )}

                {activeTab === "cursor" && (
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
                    <ol className="list-decimal space-y-1.5 pl-4 text-slate-600">
                      <li>
                        Turn the <strong>AI Agent Access (MCP)</strong> toggle{" "}
                        <strong>On</strong> above (or use the{" "}
                        <code className="font-mono text-[10px]">stdio</code> tab
                        if you prefer Cursor to spawn it automatically).
                      </li>
                      <li>
                        In <strong>Cursor</strong>, open{" "}
                        <strong>Settings → Cursor Settings → MCP</strong> and
                        click <strong>+ Add new global MCP server</strong>{" "}
                        (opens{" "}
                        <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                          ~/.cursor/mcp.json
                        </code>
                        ).
                      </li>
                      <li>
                        Paste the config below, save, and refresh the MCP list.
                      </li>
                    </ol>

                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-700">
                          {status.running
                            ? "Local HTTP Config JSON (Active)"
                            : "stdio Config JSON (or turn server On for HTTP)"}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(
                              status.running
                                ? httpConfigJson
                                : info.claude_desktop_json,
                              "cursor"
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {copiedKey === "cursor" ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy JSON
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="max-h-36 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                        {status.running
                          ? httpConfigJson
                          : info.claude_desktop_json}
                      </pre>
                    </div>
                  </div>
                )}

                {activeTab === "generic" && (
                  <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
                    <p className="text-slate-600">
                      Any MCP-compatible client (Antigravity, Windsurf, custom
                      agents) can connect via{" "}
                      <strong>Local Streamable HTTP</strong> (toggle{" "}
                      <strong>On</strong> above) or <strong>stdio</strong>:
                    </p>
                    <ul className="list-disc space-y-1 pl-4 text-slate-600">
                      <li>
                        <strong>HTTP Endpoint:</strong>{" "}
                        <code className="font-mono text-[10px]">
                          {status.endpoint_url ?? "http://127.0.0.1:3847/mcp"}
                        </code>{" "}
                        with header{" "}
                        <code className="font-mono text-[10px]">
                          Authorization: Bearer &lt;token&gt;
                        </code>
                      </li>
                      <li>
                        <strong>stdio Binary:</strong>{" "}
                        <code className="break-all font-mono text-[10px]">
                          {info.binary_path}
                        </code>
                      </li>
                      <li>
                        <strong>Shared Library Folder:</strong>{" "}
                        <code className="break-all font-mono text-[10px]">
                          {info.data_dir}
                        </code>
                      </li>
                    </ul>
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-[11px] font-medium text-slate-700">
                          HTTP MCP Config JSON
                        </span>
                        <button
                          type="button"
                          onClick={() => void copyText(httpConfigJson, "http")}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {copiedKey === "http" ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy JSON
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="max-h-36 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                        {httpConfigJson}
                      </pre>
                    </div>
                  </div>
                )}
              </div>

              {/* Sample Educator Prompt */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    Try This First Prompt
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(SAMPLE_PROMPT, "prompt")}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedKey === "prompt" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Prompt
                      </>
                    )}
                  </button>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 leading-relaxed text-slate-700">
                  {SAMPLE_PROMPT}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
