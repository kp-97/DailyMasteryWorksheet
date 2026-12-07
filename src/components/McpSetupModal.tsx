import { useEffect, useState } from "react";
import { Bot, Check, Copy, X } from "lucide-react";
import { getMcpConfigInfo } from "../lib/api";
import type { McpConfigInfo } from "../types/worksheet";

const SAMPLE_PROMPT =
  "Create a 20-minute Calculus worksheet on Chain Rule with 1 concise definition, 1 worked example, and 4 progressively harder fillable questions with a complete answer key.";

interface McpSetupModalProps {
  open: boolean;
  onClose: () => void;
}

export function McpSetupModal({ open, onClose }: McpSetupModalProps) {
  const [info, setInfo] = useState<McpConfigInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    void getMcpConfigInfo()
      .then((res) => {
        if (active) setInfo(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  async function copyText(text: string, which: "config" | "prompt") {
    try {
      await navigator.clipboard.writeText(text);
      if (which === "config") {
        setCopiedConfig(true);
        setTimeout(() => setCopiedConfig(false), 1800);
      } else {
        setCopiedPrompt(true);
        setTimeout(() => setCopiedPrompt(false), 1800);
      }
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Connect AI Agent (MCP)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-xs text-slate-700">
          <p className="leading-relaxed text-slate-600">
            Connect Claude Desktop, Cursor, or any MCP-compatible AI client to{" "}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
              dmw-mcp
            </code>{" "}
            so your assistant can author, edit, and validate worksheets directly
            in your local library with live sync.
          </p>

          {loading || !info ? (
            <div className="py-6 text-center text-slate-400">
              Inspecting local MCP binary...
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="font-medium text-slate-700">
                  dmw-mcp Binary Path
                </div>
                <div className="mt-1.5 break-all rounded bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-800 ring-1 ring-slate-200">
                  {info.binary_path}
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500">
                  Shared library directory:{" "}
                  <span className="font-mono">{info.data_dir}</span>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-800">
                    MCP Client Config JSON
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(info.claude_desktop_json, "config")
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedConfig ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy MCP Config JSON
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-44 overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
                  {info.claude_desktop_json}
                </pre>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-slate-800">
                    Sample Educator Prompt
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(SAMPLE_PROMPT, "prompt")}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {copiedPrompt ? (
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

        <div className="flex justify-end border-t border-slate-200 bg-slate-50 px-5 py-3">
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
