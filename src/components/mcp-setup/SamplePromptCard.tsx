import { Check, Copy } from "lucide-react";

export const SAMPLE_PROMPT =
  "Create a 20-minute Calculus worksheet on Chain Rule with 1 concise definition, 1 worked example, and 4 progressively harder fillable questions with a complete answer key.";

interface SamplePromptCardProps {
  copiedKey: string | null;
  onCopyText: (text: string, key: string) => void;
}

export function SamplePromptCard({
  copiedKey,
  onCopyText,
}: SamplePromptCardProps) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-semibold text-slate-900">
          Try This First Prompt
        </span>
        <button
          type="button"
          onClick={() => onCopyText(SAMPLE_PROMPT, "prompt")}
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
  );
}
