import { Check, Copy, Terminal } from "lucide-react";
import type { McpConfigInfo, McpServerStatus } from "../../types/worksheet";

export type ClientTab = "claude" | "cursor" | "generic";

interface McpClientGuidesProps {
  activeTab: ClientTab;
  onTabChange: (tab: ClientTab) => void;
  info: McpConfigInfo;
  status: McpServerStatus;
  httpConfigJson: string;
  copiedKey: string | null;
  onCopyText: (text: string, key: string) => void;
}

export function McpClientGuides({
  activeTab,
  onTabChange,
  info,
  status,
  httpConfigJson,
  copiedKey,
  onCopyText,
}: McpClientGuidesProps) {
  return (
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
              onClick={() => onTabChange(tab.id)}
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
              Open <strong>Claude Desktop</strong> → <strong>Settings</strong> →{" "}
              <strong>Developer</strong> → <strong>Edit Config</strong> (opens{" "}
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
              Paste the <strong>stdio</strong> config below into that file and
              save. (Claude Desktop launches{" "}
              <code className="font-mono text-[10px]">dmw-mcp</code>{" "}
              automatically while AI Agent Access is On.)
            </li>
            <li>
              <strong>Quit and reopen Claude Desktop</strong>. You will see the
              DailyMasteryWorksheet tools ready to use, and changes will appear
              live in this app within ~3 seconds.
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
                onClick={() => onCopyText(info.claude_desktop_json, "claude")}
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
              <code className="font-mono text-[10px]">stdio</code> tab if you
              prefer Cursor to spawn it automatically).
            </li>
            <li>
              In <strong>Cursor</strong>, open{" "}
              <strong>Settings → Cursor Settings → MCP</strong> and click{" "}
              <strong>+ Add new global MCP server</strong> (opens{" "}
              <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px]">
                ~/.cursor/mcp.json
              </code>
              ).
            </li>
            <li>Paste the config below, save, and refresh the MCP list.</li>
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
                  onCopyText(
                    status.running ? httpConfigJson : info.claude_desktop_json,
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
              {status.running ? httpConfigJson : info.claude_desktop_json}
            </pre>
          </div>
        </div>
      )}

      {activeTab === "generic" && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3.5">
          <p className="text-slate-600">
            Any MCP-compatible client (Antigravity, Windsurf, custom agents) can
            connect via <strong>Local Streamable HTTP</strong> (toggle{" "}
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
                onClick={() => onCopyText(httpConfigJson, "http")}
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
  );
}
