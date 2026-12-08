import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Power,
  Radio,
} from "lucide-react";
import type { McpServerStatus } from "../../types/worksheet";

interface McpAccessControlCardProps {
  status: McpServerStatus;
  toggling: boolean;
  error: string | null;
  copiedKey: string | null;
  healthState: "idle" | "checking" | "ok" | "fail";
  onToggleServer: () => void;
  onCopyText: (text: string, key: string) => void;
  onTestConnection: () => void;
}

export function McpAccessControlCard({
  status,
  toggling,
  error,
  copiedKey,
  healthState,
  onToggleServer,
  onCopyText,
  onTestConnection,
}: McpAccessControlCardProps) {
  return (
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
          onClick={onToggleServer}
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
            <strong>dmw-mcp binary not found yet.</strong> In dev mode, build it
            once with{" "}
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
                <span className="truncate flex-1">{status.endpoint_url}</span>
                <button
                  type="button"
                  onClick={() => onCopyText(status.endpoint_url!, "url")}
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
                  <span className="truncate flex-1">{status.token}</span>
                  <button
                    type="button"
                    onClick={() => onCopyText(status.token!, "token")}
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
              onClick={onTestConnection}
              disabled={healthState === "checking"}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <Radio className="h-3.5 w-3.5 text-slate-500" />
              {healthState === "checking" ? "Testing..." : "Test Connection"}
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
  );
}
