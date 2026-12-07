import { useMemo } from "react";
import katex from "katex";

interface MathTextProps {
  text: string;
  className?: string;
}

interface Segment {
  kind: "text" | "inline" | "display";
  value: string;
}

/**
 * Splits prose containing inline `$...$` / `\(...\)` and display `$$...$$` / `\[...\]`
 * math expressions into ordered segments.
 */
function parseMathSegments(input: string): Segment[] {
  const segments: Segment[] = [];
  const regex =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)(?:\\.|[^$\\])+?(?<!\\)\$)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        kind: "text",
        value: input.slice(lastIndex, match.index),
      });
    }

    const token = match[0];
    if (token.startsWith("$$") && token.endsWith("$$")) {
      segments.push({ kind: "display", value: token.slice(2, -2).trim() });
    } else if (token.startsWith("\\[") && token.endsWith("\\]")) {
      segments.push({ kind: "display", value: token.slice(2, -2).trim() });
    } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
      segments.push({ kind: "inline", value: token.slice(2, -2).trim() });
    } else if (token.startsWith("$") && token.endsWith("$")) {
      segments.push({ kind: "inline", value: token.slice(1, -1).trim() });
    } else {
      segments.push({ kind: "text", value: token });
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ kind: "text", value: input.slice(lastIndex) });
  }

  return segments;
}

export function MathText({ text, className = "" }: MathTextProps) {
  const rendered = useMemo(() => {
    if (!text) return [];
    return parseMathSegments(text).map((seg, idx) => {
      if (seg.kind === "text") {
        return { key: idx, kind: "text" as const, content: seg.value };
      }
      try {
        const html = katex.renderToString(seg.value, {
          displayMode: seg.kind === "display",
          throwOnError: true,
          strict: "ignore",
        });
        return { key: idx, kind: seg.kind, html, error: null };
      } catch (err) {
        return {
          key: idx,
          kind: "error" as const,
          raw: seg.value,
          error: err instanceof Error ? err.message : "Invalid LaTeX",
        };
      }
    });
  }, [text]);

  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {rendered.map((item) => {
        if (item.kind === "text") {
          return <span key={item.key}>{item.content}</span>;
        }
        if (item.kind === "error") {
          return (
            <span
              key={item.key}
              title={item.error}
              className="mx-0.5 inline-block rounded bg-rose-50 px-1.5 py-0.5 font-mono text-xs text-rose-700 ring-1 ring-rose-200"
            >
              {item.raw}
            </span>
          );
        }
        if (item.kind === "display") {
          return (
            <span
              key={item.key}
              className="my-2 block overflow-x-auto text-center"
              dangerouslySetInnerHTML={{ __html: item.html }}
            />
          );
        }
        return (
          <span
            key={item.key}
            dangerouslySetInnerHTML={{ __html: item.html }}
          />
        );
      })}
    </span>
  );
}
