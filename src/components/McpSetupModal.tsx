import { useEffect, useMemo, useState } from "react";
import { Bot, Loader2, X } from "lucide-react";
import {
  getMcpConfigInfo,
  getMcpServerStatus,
  startMcpServer,
  stopMcpServer,
  testMcpConnectionCmd,
} from "../lib/api";
import type { McpConfigInfo, McpServerStatus } from "../types/worksheet";
import { McpAccessControlCard } from "./mcp-setup/McpAccessControlCard";
import { type ClientTab, McpClientGuides } from "./mcp-setup/McpClientGuides";
import { SamplePromptCard } from "./mcp-setup/SamplePromptCard";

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
              <McpAccessControlCard
                status={status}
                toggling={toggling}
                error={error}
                copiedKey={copiedKey}
                healthState={healthState}
                onToggleServer={() => void handleToggleServer()}
                onCopyText={(text, key) => void copyText(text, key)}
                onTestConnection={() => void handleTestConnection()}
              />

              <McpClientGuides
                activeTab={activeTab}
                onTabChange={setActiveTab}
                info={info}
                status={status}
                httpConfigJson={httpConfigJson}
                copiedKey={copiedKey}
                onCopyText={(text, key) => void copyText(text, key)}
              />

              <SamplePromptCard
                copiedKey={copiedKey}
                onCopyText={(text, key) => void copyText(text, key)}
              />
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
