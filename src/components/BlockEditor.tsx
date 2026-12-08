import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  GripVertical,
  HelpCircle,
  Image as ImageIcon,
  KeyRound,
  Lightbulb,
  Plus,
  SeparatorHorizontal,
  Settings2,
  Trash2,
  Type,
} from "lucide-react";
import { useWorksheetStore } from "../store/useWorksheetStore";
import { MathSnippetBar } from "./MathSnippetBar";
import { MathText } from "./MathText";
import {
  insertSnippetIntoElement,
  reorderByInsertionSlot,
  type MathSnippet,
} from "../lib/mathSnippets";
import type {
  Alignment,
  AnswerBlock,
  Block,
  BlockType,
  CalloutKind,
  DefinitionBlock,
  DiagramBlock,
  DiagramKind,
  Difficulty,
  ExplanationBlock,
  PaperSize,
  QuestionBlock,
  SectionBlock,
  WorkspaceKind,
} from "../types/worksheet";

function nextBlockId(blocks: Block[], prefix: string): string {
  const existing = new Set(blocks.map((b) => b.id));
  for (let i = 1; i < 1000; i += 1) {
    const candidate = `${prefix}_${String(i).padStart(2, "0")}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `${prefix}_${Date.now().toString(36)}`;
}

function createBlock(type: BlockType, existingBlocks: Block[]): Block {
  switch (type) {
    case "section":
      return {
        type: "section",
        id: nextBlockId(existingBlocks, "sec"),
        title: "New Section",
        description: null,
        page_break_before: false,
      };
    case "definition":
      return {
        type: "definition",
        id: nextBlockId(existingBlocks, "def"),
        term: "Key Term",
        statement: "State the formal definition using $math$ as needed.",
        intuition: null,
        notation: [],
        page_break_before: false,
      };
    case "explanation":
      return {
        type: "explanation",
        id: nextBlockId(existingBlocks, "exp"),
        title: "Worked Example",
        body: "Walk through the reasoning step by step.",
        steps: [],
        callout: null,
        page_break_before: false,
      };
    case "question":
      return {
        type: "question",
        id: nextBlockId(existingBlocks, "q"),
        prompt: "Evaluate or solve the problem.",
        parts: [],
        difficulty: "standard",
        points: 4,
        workspace: { kind: "lined", height_mm: 35, lines: null },
        fillable: true,
        page_break_before: false,
      };
    case "answer": {
      const lastQuestion = [...existingBlocks]
        .reverse()
        .find((b): b is QuestionBlock => b.type === "question");
      return {
        type: "answer",
        id: nextBlockId(existingBlocks, "ans"),
        question_id: lastQuestion?.id ?? null,
        final_answer: "",
        steps: [],
        notes: null,
        page_break_before: false,
      };
    }
    case "diagram":
      return {
        type: "diagram",
        id: nextBlockId(existingBlocks, "diag"),
        kind: "tikz",
        source:
          "\\begin{tikzpicture}\n  \\draw[->] (-0.5,0) -- (4,0) node[right] {$x$};\n  \\draw[->] (0,-0.5) -- (0,2.5) node[above] {$y$};\n  \\draw[thick, domain=0:3.5, smooth] plot (\\x, {0.2*\\x*\\x});\n\\end{tikzpicture}",
        caption: null,
        alt_text: null,
        width_fraction: 0.75,
        alignment: "center",
        page_break_before: false,
      };
  }
}

const BLOCK_META: Record<
  BlockType,
  { label: string; badgeClass: string; icon: typeof Type }
> = {
  section: {
    label: "Section",
    badgeClass: "bg-slate-100 text-slate-700 ring-slate-200",
    icon: Type,
  },
  definition: {
    label: "Definition",
    badgeClass: "bg-sky-50 text-sky-700 ring-sky-200",
    icon: BookOpen,
  },
  explanation: {
    label: "Explanation",
    badgeClass: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    icon: Lightbulb,
  },
  question: {
    label: "Question",
    badgeClass: "bg-amber-50 text-amber-800 ring-amber-200",
    icon: HelpCircle,
  },
  answer: {
    label: "Answer",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    icon: KeyRound,
  },
  diagram: {
    label: "Diagram",
    badgeClass: "bg-violet-50 text-violet-700 ring-violet-200",
    icon: ImageIcon,
  },
};

function blockSummaryLine(block: Block): string {
  switch (block.type) {
    case "section":
      return block.title || "Untitled section";
    case "definition":
      return block.term || "Untitled definition";
    case "explanation":
      return block.title || "Untitled explanation";
    case "question":
      return block.prompt.slice(0, 90) || "Empty question";
    case "answer":
      return `${block.question_id ? `For ${block.question_id}: ` : ""}${
        block.final_answer.slice(0, 70) || "Empty answer"
      }`;
    case "diagram":
      return block.caption || `${block.kind.toUpperCase()} diagram`;
  }
}

export function BlockEditor() {
  const activeDoc = useWorksheetStore((s) => s.activeDoc);
  const preview = useWorksheetStore((s) => s.preview);
  const updateActiveDoc = useWorksheetStore((s) => s.updateActiveDoc);

  const [headerExpanded, setHeaderExpanded] = useState(true);
  const [headerFooterExpanded, setHeaderFooterExpanded] = useState(false);
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [mathPreviewIds, setMathPreviewIds] = useState<Record<string, boolean>>(
    {}
  );

  // Track last focused text input / textarea for quick-insert LaTeX snippets
  const lastFocusedInputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(
    null
  );

  // Pointer-based drag-and-drop state (WebView2-safe on Windows)
  const blockListRef = useRef<HTMLDivElement | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [dropSlot, setDropSlot] = useState<number | null>(null);
  const pendingDragRef = useRef<{
    index: number;
    startX: number;
    startY: number;
  } | null>(null);

  const diagnosticsByBlock = useMemo(() => {
    const map: Record<string, NonNullable<typeof preview>["result"]["diagnostics"]> = {};
    for (const d of preview?.result.diagnostics ?? []) {
      if (d.block_id) {
        if (!map[d.block_id]) map[d.block_id] = [];
        map[d.block_id].push(d);
      }
    }
    return map;
  }, [preview?.result.diagnostics]);

  const findDropSlotAtPoint = (x: number, y: number): number | null => {
    const els = document.elementsFromPoint(x, y);
    for (const el of els) {
      const rawIdx = (el as HTMLElement).dataset?.blockIndex;
      if (rawIdx === undefined) continue;
      const idx = Number.parseInt(rawIdx, 10);
      if (Number.isNaN(idx)) continue;
      const rect = el.getBoundingClientRect();
      return y < rect.top + rect.height / 2 ? idx : idx + 1;
    }

    // Fallback when cursor is in the vertical gap between block cards
    const container = blockListRef.current;
    if (!container) return null;
    const containerRect = container.getBoundingClientRect();
    if (
      x < containerRect.left - 40 ||
      x > containerRect.right + 40 ||
      y < containerRect.top - 40 ||
      y > containerRect.bottom + 40
    ) {
      return null;
    }
    const cards = container.querySelectorAll<HTMLElement>("[data-block-index]");
    for (const card of cards) {
      const idx = Number.parseInt(card.dataset.blockIndex ?? "", 10);
      if (Number.isNaN(idx)) continue;
      const rect = card.getBoundingClientRect();
      if (y < rect.top + rect.height / 2) {
        return idx;
      }
    }
    return cards.length > 0 ? cards.length : null;
  };

  useEffect(() => {
    const cancelDrag = () => {
      pendingDragRef.current = null;
      setDraggingIndex(null);
      setDragPos(null);
      setDropSlot(null);
    };

    const onPointerMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (pending && draggingIndex === null) {
        const dx = e.clientX - pending.startX;
        const dy = e.clientY - pending.startY;
        if (Math.hypot(dx, dy) >= 4) {
          setDraggingIndex(pending.index);
          setDragPos({ x: e.clientX, y: e.clientY });
          setDropSlot(findDropSlotAtPoint(e.clientX, e.clientY));
        }
        return;
      }

      if (draggingIndex !== null) {
        setDragPos({ x: e.clientX, y: e.clientY });
        setDropSlot(findDropSlotAtPoint(e.clientX, e.clientY));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const activeIndex = draggingIndex;
      pendingDragRef.current = null;
      if (activeIndex === null) return;

      const finalSlot = findDropSlotAtPoint(e.clientX, e.clientY) ?? dropSlot;
      setDraggingIndex(null);
      setDragPos(null);
      setDropSlot(null);

      if (finalSlot !== null) {
        updateActiveDoc((doc) => {
          const reordered = reorderByInsertionSlot(
            doc.blocks,
            activeIndex,
            finalSlot
          );
          if (!reordered) return doc;
          return { ...doc, blocks: reordered };
        });
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (draggingIndex !== null || pendingDragRef.current)) {
        cancelDrag();
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", cancelDrag);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", cancelDrag);
      window.removeEventListener("keydown", onKeyDown);
    };
  });

  if (!activeDoc) {
    return (
      <div className="flex flex-1 items-center justify-center bg-slate-50 p-8 text-center">
        <p className="text-sm text-slate-500">
          Select a worksheet from the sidebar or create a new one.
        </p>
      </div>
    );
  }

  const questionIds = activeDoc.blocks
    .filter((b): b is QuestionBlock => b.type === "question")
    .map((q) => q.id);

  function addBlock(type: BlockType) {
    updateActiveDoc((doc) => ({
      ...doc,
      blocks: [...doc.blocks, createBlock(type, doc.blocks)],
    }));
  }

  function updateBlock(index: number, nextBlock: Block) {
    updateActiveDoc((doc) => {
      const blocks = [...doc.blocks];
      blocks[index] = nextBlock;
      return { ...doc, blocks };
    });
  }

  function moveBlock(index: number, delta: -1 | 1) {
    updateActiveDoc((doc) => {
      const target = index + delta;
      if (target < 0 || target >= doc.blocks.length) return doc;
      const blocks = [...doc.blocks];
      const [item] = blocks.splice(index, 1);
      blocks.splice(target, 0, item);
      return { ...doc, blocks };
    });
  }

  function duplicateBlock(index: number) {
    updateActiveDoc((doc) => {
      const orig = doc.blocks[index];
      const prefix = orig.id.split("_")[0] || orig.type.slice(0, 3);
      const copy: Block = {
        ...structuredClone(orig),
        id: nextBlockId(doc.blocks, prefix),
      };
      const blocks = [...doc.blocks];
      blocks.splice(index + 1, 0, copy);
      return { ...doc, blocks };
    });
  }

  function deleteBlock(index: number) {
    updateActiveDoc((doc) => ({
      ...doc,
      blocks: doc.blocks.filter((_, i) => i !== index),
    }));
  }

  function handleFocusCapture(e: React.FocusEvent<HTMLElement>) {
    const target = e.target;
    if (
      target instanceof HTMLTextAreaElement ||
      (target instanceof HTMLInputElement &&
        (target.type === "text" || target.type === "search" || target.type === ""))
    ) {
      lastFocusedInputRef.current = target;
    }
  }

  function handleInsertSnippet(snippet: MathSnippet): boolean {
    const el = lastFocusedInputRef.current;
    if (!el || !el.isConnected || el.disabled || el.readOnly) {
      return false;
    }
    insertSnippetIntoElement(el, snippet);
    return true;
  }

  function beginBlockDrag(e: React.PointerEvent, index: number) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    pendingDragRef.current = {
      index,
      startX: e.clientX,
      startY: e.clientY,
    };
  }

  const draggingBlock =
    draggingIndex !== null ? activeDoc.blocks[draggingIndex] ?? null : null;

  return (
    <section
      onFocusCapture={handleFocusCapture}
      className="flex h-full min-w-0 flex-1 flex-col overflow-hidden border-r border-slate-200 bg-slate-50/70"
    >
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="mx-auto max-w-3xl space-y-4">
          {/* Worksheet Header & Layout Settings */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
            <button
              type="button"
              onClick={() => setHeaderExpanded((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50/70"
            >
              <div className="flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-slate-500" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Worksheet Header &amp; Layout
                </span>
              </div>
              {headerExpanded ? (
                <ChevronDown className="h-4 w-4 text-slate-400" />
              ) : (
                <ChevronRight className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {headerExpanded && (
              <div className="space-y-3 border-t border-slate-100 p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="text-[11px] font-medium text-slate-600">
                      Title
                    </span>
                    <input
                      type="text"
                      value={activeDoc.metadata.title}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          metadata: { ...doc.metadata, title: e.target.value },
                        }))
                      }
                      placeholder="Untitled Worksheet"
                      className="mt-1 w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">
                      Subtitle
                    </span>
                    <input
                      type="text"
                      value={activeDoc.metadata.subtitle ?? ""}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          metadata: {
                            ...doc.metadata,
                            subtitle: e.target.value || null,
                          },
                        }))
                      }
                      placeholder="e.g. Daily Mastery Check #4"
                      className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">
                      Subject
                    </span>
                    <input
                      type="text"
                      value={activeDoc.metadata.subject}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          metadata: { ...doc.metadata, subject: e.target.value },
                        }))
                      }
                      placeholder="e.g. Calculus II"
                      className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">
                      Date
                    </span>
                    <input
                      type="text"
                      value={activeDoc.metadata.date ?? ""}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          metadata: {
                            ...doc.metadata,
                            date: e.target.value || null,
                          },
                        }))
                      }
                      placeholder="YYYY-MM-DD"
                      className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    />
                  </label>

                  <label className="block">
                    <span className="text-[11px] font-medium text-slate-600">
                      Duration
                    </span>
                    <input
                      type="text"
                      value={activeDoc.metadata.duration ?? ""}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          metadata: {
                            ...doc.metadata,
                            duration: e.target.value || null,
                          },
                        }))
                      }
                      placeholder="e.g. 25 min"
                      className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    />
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="text-[11px] font-medium text-slate-600">
                      Instructions
                    </span>
                    <textarea
                      rows={2}
                      value={activeDoc.metadata.instructions ?? ""}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          metadata: {
                            ...doc.metadata,
                            instructions: e.target.value || null,
                          },
                        }))
                      }
                      placeholder="Brief directions for students..."
                      className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    />
                  </label>
                </div>

                {/* Layout toggles */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-600">
                      Paper
                    </span>
                    <select
                      value={activeDoc.layout.paper_size}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          layout: {
                            ...doc.layout,
                            paper_size: e.target.value as PaperSize,
                          },
                        }))
                      }
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                    >
                      <option value="a4">A4</option>
                      <option value="letter">US Letter</option>
                    </select>
                  </label>

                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={activeDoc.metadata.show_student_header}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          metadata: {
                            ...doc.metadata,
                            show_student_header: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-slate-900"
                    />
                    <span>Show Student Header</span>
                  </label>

                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={activeDoc.layout.interactive_forms}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          layout: {
                            ...doc.layout,
                            interactive_forms: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-slate-900"
                    />
                    <span>Fillable PDF Forms</span>
                  </label>

                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={activeDoc.layout.print_grayscale_safe}
                      onChange={(e) =>
                        updateActiveDoc((doc) => ({
                          ...doc,
                          layout: {
                            ...doc.layout,
                            print_grayscale_safe: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-slate-900"
                    />
                    <span>Grayscale-Safe Print</span>
                  </label>
                </div>

                {/* Collapsible Header & Footer overrides */}
                <div className="border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setHeaderFooterExpanded((v) => !v)}
                    className="flex w-full items-center justify-between rounded-md py-1 text-left text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    <span className="flex items-center gap-1.5">
                      {headerFooterExpanded ? (
                        <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      <span>Header &amp; Footer</span>
                      {(activeDoc.metadata.header_left ||
                        activeDoc.metadata.header_center ||
                        activeDoc.metadata.header_right ||
                        activeDoc.metadata.footer_left ||
                        activeDoc.metadata.footer_center ||
                        activeDoc.metadata.footer_right) && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                          Custom
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] font-normal text-slate-400">
                      Leave blank for defaults
                    </span>
                  </button>

                  {headerFooterExpanded && (
                    <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <label className="block">
                        <span className="text-[11px] font-medium text-slate-600">
                          Header Left
                        </span>
                        <input
                          type="text"
                          value={activeDoc.metadata.header_left ?? ""}
                          onChange={(e) =>
                            updateActiveDoc((doc) => ({
                              ...doc,
                              metadata: {
                                ...doc.metadata,
                                header_left: e.target.value || null,
                              },
                            }))
                          }
                          placeholder="Default: title"
                          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                        />
                      </label>

                      <label className="block">
                        <span className="text-[11px] font-medium text-slate-600">
                          Header Center
                        </span>
                        <input
                          type="text"
                          value={activeDoc.metadata.header_center ?? ""}
                          onChange={(e) =>
                            updateActiveDoc((doc) => ({
                              ...doc,
                              metadata: {
                                ...doc.metadata,
                                header_center: e.target.value || null,
                              },
                            }))
                          }
                          placeholder="Default: blank"
                          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                        />
                      </label>

                      <label className="block">
                        <span className="text-[11px] font-medium text-slate-600">
                          Header Right
                        </span>
                        <input
                          type="text"
                          value={activeDoc.metadata.header_right ?? ""}
                          onChange={(e) =>
                            updateActiveDoc((doc) => ({
                              ...doc,
                              metadata: {
                                ...doc.metadata,
                                header_right: e.target.value || null,
                              },
                            }))
                          }
                          placeholder="Default: mode"
                          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                        />
                      </label>

                      <label className="block">
                        <span className="text-[11px] font-medium text-slate-600">
                          Footer Left
                        </span>
                        <input
                          type="text"
                          value={activeDoc.metadata.footer_left ?? ""}
                          onChange={(e) =>
                            updateActiveDoc((doc) => ({
                              ...doc,
                              metadata: {
                                ...doc.metadata,
                                footer_left: e.target.value || null,
                              },
                            }))
                          }
                          placeholder="Default: subject"
                          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                        />
                      </label>

                      <label className="block">
                        <span className="text-[11px] font-medium text-slate-600">
                          Footer Center
                        </span>
                        <input
                          type="text"
                          value={activeDoc.metadata.footer_center ?? ""}
                          onChange={(e) =>
                            updateActiveDoc((doc) => ({
                              ...doc,
                              metadata: {
                                ...doc.metadata,
                                footer_center: e.target.value || null,
                              },
                            }))
                          }
                          placeholder="Default: blank"
                          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                        />
                      </label>

                      <label className="block">
                        <span className="text-[11px] font-medium text-slate-600">
                          Footer Right
                        </span>
                        <input
                          type="text"
                          value={activeDoc.metadata.footer_right ?? ""}
                          onChange={(e) =>
                            updateActiveDoc((doc) => ({
                              ...doc,
                              metadata: {
                                ...doc.metadata,
                                footer_right: e.target.value || null,
                              },
                            }))
                          }
                          placeholder="Default: Page X of Y"
                          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Add Block Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Add Block
            </span>
            {(
              [
                "section",
                "definition",
                "explanation",
                "question",
                "answer",
                "diagram",
              ] as BlockType[]
            ).map((type) => {
              const meta = BLOCK_META[type];
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => addBlock(type)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  <Plus className="h-3 w-3 text-slate-500" />
                  {meta.label}
                </button>
              );
            })}
          </div>

          {/* Quick-Insert LaTeX Math Snippet Palette */}
          <MathSnippetBar onInsert={handleInsertSnippet} />

          {/* Ordered Block List */}
          {activeDoc.blocks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
              <p className="text-xs text-slate-500">
                This worksheet has no blocks yet. Use the toolbar above to add a
                Section, Definition, or Question.
              </p>
            </div>
          ) : (
            <div
              ref={blockListRef}
              className={`space-y-3 ${draggingIndex !== null ? "select-none" : ""}`}
            >
              {activeDoc.blocks.map((block, index) => {
                const meta = BLOCK_META[block.type];
                const Icon = meta.icon;
                const isCollapsed = !!collapsedIds[block.id];
                const showPreview = mathPreviewIds[block.id] ?? true;
                const blockDiags = diagnosticsByBlock[block.id] ?? [];
                const isDraggedCard = draggingIndex === index;
                const isValidDropSlot =
                  draggingIndex !== null &&
                  dropSlot !== null &&
                  dropSlot !== draggingIndex &&
                  dropSlot !== draggingIndex + 1;
                const showTopIndicator = isValidDropSlot && dropSlot === index;
                const showBottomIndicator =
                  isValidDropSlot &&
                  index === activeDoc.blocks.length - 1 &&
                  dropSlot === activeDoc.blocks.length;

                return (
                  <div
                    key={`${block.id}-${index}`}
                    data-block-index={index}
                    className="relative"
                  >
                    {showTopIndicator && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -top-2 right-0 left-0 z-10 flex items-center"
                      >
                        <span className="h-2 w-2 rounded-full bg-blue-500" />
                        <span className="h-0.5 flex-1 rounded-full bg-blue-500" />
                        <span className="h-2 w-2 rounded-full bg-blue-500" />
                      </div>
                    )}

                    {block.page_break_before && (
                      <div
                        aria-label="Page break before this block"
                        className="mb-2 flex items-center gap-2 px-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-500 select-none"
                      >
                        <span className="flex-1 border-t border-dashed border-indigo-300" />
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 ring-1 ring-indigo-200/80">
                          <SeparatorHorizontal className="h-2.5 w-2.5" />
                          Page Break
                        </span>
                        <span className="flex-1 border-t border-dashed border-indigo-300" />
                      </div>
                    )}

                    <div
                      className={`overflow-hidden rounded-xl border bg-white shadow-2xs transition ${
                        isDraggedCard
                          ? "opacity-45 ring-2 ring-blue-300/80"
                          : ""
                      } ${
                        blockDiags.some((d) => d.severity === "error")
                          ? "border-rose-300 ring-1 ring-rose-200"
                          : "border-slate-200"
                      }`}
                    >
                      {/* Block card header */}
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <button
                            type="button"
                            title="Drag to reorder block"
                            aria-label={`Drag to reorder ${meta.label} ${block.id}`}
                            onPointerDown={(e) => beginBlockDrag(e, index)}
                            className="cursor-grab touch-none rounded p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-600 active:cursor-grabbing"
                          >
                            <GripVertical className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCollapsedIds((prev) => ({
                                ...prev,
                                [block.id]: !prev[block.id],
                              }))
                            }
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                          >
                            {isCollapsed ? (
                              <ChevronRight className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </button>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ring-1 ${meta.badgeClass}`}
                          >
                            <Icon className="h-3 w-3" />
                            {meta.label}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {block.id}
                          </span>
                          {isCollapsed && (
                            <span className="truncate text-xs text-slate-600">
                              {blockSummaryLine(block)}
                            </span>
                          )}
                        </div>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          title={
                            block.page_break_before
                              ? "Remove page break before block"
                              : "Start this block on a new page"
                          }
                          aria-pressed={!!block.page_break_before}
                          onClick={() =>
                            updateBlock(index, {
                              ...block,
                              page_break_before: !block.page_break_before,
                            })
                          }
                          className={`inline-flex items-center gap-1 rounded px-1.5 py-1 text-[11px] font-medium transition ${
                            block.page_break_before
                              ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100"
                              : "text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                          }`}
                        >
                          <SeparatorHorizontal className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">New page</span>
                        </button>
                        {block.type !== "diagram" && (
                          <button
                            type="button"
                            title="Toggle KaTeX math preview"
                            onClick={() =>
                              setMathPreviewIds((prev) => ({
                                ...prev,
                                [block.id]: !(prev[block.id] ?? true),
                              }))
                            }
                            className={`rounded p-1 transition ${
                              showPreview
                                ? "bg-slate-200/80 text-slate-800"
                                : "text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          title="Move up"
                          disabled={index === 0}
                          onClick={() => moveBlock(index, -1)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Move down"
                          disabled={index === activeDoc.blocks.length - 1}
                          onClick={() => moveBlock(index, 1)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Duplicate block"
                          onClick={() => duplicateBlock(index)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete block"
                          onClick={() => deleteBlock(index)}
                          className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline diagnostics banner */}
                    {blockDiags.length > 0 && (
                      <div className="space-y-1 border-b border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
                        {blockDiags.map((diag, dIdx) => (
                          <div key={dIdx} className="flex items-start gap-2">
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                            <div>
                              <span className="font-medium">{diag.message}</span>
                              {diag.tex_line && (
                                <span className="ml-1.5 font-mono text-[11px] text-rose-600">
                                  (line {diag.tex_line})
                                </span>
                              )}
                              {diag.hint && (
                                <div className="mt-0.5 text-[11px] text-rose-700">
                                  {diag.hint}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Block form body */}
                    {!isCollapsed && (
                      <div className="space-y-3 p-3.5">
                        {block.type === "section" && (
                          <SectionForm
                            block={block}
                            showPreview={showPreview}
                            onChange={(b) => updateBlock(index, b)}
                          />
                        )}
                        {block.type === "definition" && (
                          <DefinitionForm
                            block={block}
                            showPreview={showPreview}
                            onChange={(b) => updateBlock(index, b)}
                          />
                        )}
                        {block.type === "explanation" && (
                          <ExplanationForm
                            block={block}
                            showPreview={showPreview}
                            onChange={(b) => updateBlock(index, b)}
                          />
                        )}
                        {block.type === "question" && (
                          <QuestionForm
                            block={block}
                            showPreview={showPreview}
                            onChange={(b) => updateBlock(index, b)}
                          />
                        )}
                        {block.type === "answer" && (
                          <AnswerForm
                            block={block}
                            questionIds={questionIds}
                            showPreview={showPreview}
                            onChange={(b) => updateBlock(index, b)}
                          />
                        )}
                        {block.type === "diagram" && (
                          <DiagramForm
                            block={block}
                            onChange={(b) => updateBlock(index, b)}
                          />
                        )}
                      </div>
                    )}
                    </div>

                    {showBottomIndicator && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute right-0 -bottom-2 left-0 z-10 flex items-center"
                      >
                        <span className="h-2 w-2 rounded-full bg-blue-500" />
                        <span className="h-0.5 flex-1 rounded-full bg-blue-500" />
                        <span className="h-2 w-2 rounded-full bg-blue-500" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Floating drag ghost pill */}
      {draggingBlock && dragPos && (
        <div
          style={{ left: dragPos.x + 14, top: dragPos.y + 14 }}
          className="pointer-events-none fixed z-50 flex max-w-xs items-center gap-2 rounded-lg border border-blue-300 bg-white/95 px-3 py-1.5 shadow-lg ring-1 ring-blue-200/70 backdrop-blur-xs"
        >
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-blue-500" />
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ${BLOCK_META[draggingBlock.type].badgeClass}`}
          >
            {BLOCK_META[draggingBlock.type].label}
          </span>
          <span className="truncate text-xs font-medium text-slate-700">
            {blockSummaryLine(draggingBlock)}
          </span>
        </div>
      )}
    </section>
  );
}

function SectionForm({
  block,
  showPreview,
  onChange,
}: {
  block: SectionBlock;
  showPreview: boolean;
  onChange: (b: SectionBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Section Title
        </span>
        <input
          type="text"
          value={block.title}
          onChange={(e) => onChange({ ...block, title: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Description (optional)
        </span>
        <textarea
          rows={2}
          value={block.description ?? ""}
          onChange={(e) =>
            onChange({ ...block, description: e.target.value || null })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
        <input
          type="checkbox"
          checked={block.page_break_before}
          onChange={(e) =>
            onChange({ ...block, page_break_before: e.target.checked })
          }
          className="rounded border-slate-300"
        />
        <span>Start on a new page</span>
      </label>
      {showPreview && block.description && (
        <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <MathText text={block.description} />
        </div>
      )}
    </div>
  );
}

function DefinitionForm({
  block,
  showPreview,
  onChange,
}: {
  block: DefinitionBlock;
  showPreview: boolean;
  onChange: (b: DefinitionBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Term</span>
        <input
          type="text"
          value={block.term}
          onChange={(e) => onChange({ ...block, term: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Formal Statement (supports $LaTeX$)
        </span>
        <textarea
          rows={3}
          value={block.statement}
          onChange={(e) => onChange({ ...block, statement: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Intuition (optional)
        </span>
        <textarea
          rows={2}
          value={block.intuition ?? ""}
          onChange={(e) =>
            onChange({ ...block, intuition: e.target.value || null })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>
      {showPreview && (block.statement || block.intuition) && (
        <div className="rounded-md border border-sky-100 bg-sky-50/50 px-3 py-2 text-xs text-slate-800">
          <div className="font-semibold text-sky-900">{block.term}</div>
          <div className="mt-1">
            <MathText text={block.statement} />
          </div>
          {block.intuition && (
            <div className="mt-1.5 border-t border-sky-100 pt-1.5 text-[11px] text-slate-600">
              <MathText text={block.intuition} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ExplanationForm({
  block,
  showPreview,
  onChange,
}: {
  block: ExplanationBlock;
  showPreview: boolean;
  onChange: (b: ExplanationBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Title</span>
        <input
          type="text"
          value={block.title}
          onChange={(e) => onChange({ ...block, title: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">Body</span>
        <textarea
          rows={3}
          value={block.body}
          onChange={(e) => onChange({ ...block, body: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Steps (one per line)
        </span>
        <textarea
          rows={3}
          value={block.steps.join("\n")}
          onChange={(e) =>
            onChange({
              ...block,
              steps: e.target.value
                .split("\n")
                .map((s) => s.trim())
                .filter((s) => s.length > 0),
            })
          }
          placeholder="Step 1...&#10;Step 2..."
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Callout
          </span>
          <select
            value={block.callout?.kind ?? "none"}
            onChange={(e) => {
              const val = e.target.value;
              if (val === "none") {
                onChange({ ...block, callout: null });
              } else {
                onChange({
                  ...block,
                  callout: {
                    kind: val as CalloutKind,
                    text: block.callout?.text ?? "",
                  },
                });
              }
            }}
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="none">None</option>
            <option value="tip">Tip</option>
            <option value="pitfall">Common Pitfall</option>
          </select>
        </label>
        {block.callout && (
          <label className="block sm:col-span-2">
            <span className="text-[11px] font-medium text-slate-600">
              Callout Text
            </span>
            <input
              type="text"
              value={block.callout.text}
              onChange={(e) =>
                onChange({
                  ...block,
                  callout: { ...block.callout!, text: e.target.value },
                })
              }
              className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
            />
          </label>
        )}
      </div>

      {showPreview && (block.body || block.steps.length > 0) && (
        <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-800">
          <MathText text={block.body} />
          {block.steps.length > 0 && (
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-700">
              {block.steps.map((step, i) => (
                <li key={i}>
                  <MathText text={step} />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

function QuestionForm({
  block,
  showPreview,
  onChange,
}: {
  block: QuestionBlock;
  showPreview: boolean;
  onChange: (b: QuestionBlock) => void;
}) {
  const wsKind: WorkspaceKind = block.workspace?.kind ?? "blank";
  const wsHeight = block.workspace?.height_mm ?? 35;

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Question Prompt (supports $LaTeX$)
        </span>
        <textarea
          rows={3}
          value={block.prompt}
          onChange={(e) => onChange({ ...block, prompt: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Points</span>
          <input
            type="number"
            min={0}
            max={100}
            value={block.points ?? ""}
            onChange={(e) =>
              onChange({
                ...block,
                points:
                  e.target.value === "" ? null : Number.parseInt(e.target.value, 10),
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
          />
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Difficulty
          </span>
          <select
            value={block.difficulty ?? ""}
            onChange={(e) =>
              onChange({
                ...block,
                difficulty: (e.target.value || null) as Difficulty | null,
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
          >
            <option value="">Unspecified</option>
            <option value="foundational">Foundational</option>
            <option value="standard">Standard</option>
            <option value="challenge">Challenge</option>
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Workspace
          </span>
          <select
            value={wsKind}
            onChange={(e) =>
              onChange({
                ...block,
                workspace: {
                  kind: e.target.value as WorkspaceKind,
                  height_mm: wsHeight,
                  lines: block.workspace?.lines ?? null,
                },
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
          >
            <option value="blank">Blank Box</option>
            <option value="lined">Lined</option>
            <option value="grid">Grid</option>
            <option value="short_answer">Short Answer</option>
            <option value="none">None</option>
          </select>
        </label>

        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Height (mm)
          </span>
          <input
            type="number"
            min={8}
            max={180}
            disabled={wsKind === "none"}
            value={wsHeight}
            onChange={(e) =>
              onChange({
                ...block,
                workspace: {
                  kind: wsKind,
                  height_mm: Number.parseInt(e.target.value, 10) || 35,
                  lines: block.workspace?.lines ?? null,
                },
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
          />
        </label>
      </div>

      <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700">
        <input
          type="checkbox"
          checked={block.fillable}
          onChange={(e) => onChange({ ...block, fillable: e.target.checked })}
          className="rounded border-slate-300"
        />
        <span>Fillable PDF answer field (AcroForm)</span>
      </label>

      {showPreview && block.prompt && (
        <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-800">
          <MathText text={block.prompt} />
        </div>
      )}
    </div>
  );
}

function AnswerForm({
  block,
  questionIds,
  showPreview,
  onChange,
}: {
  block: AnswerBlock;
  questionIds: string[];
  showPreview: boolean;
  onChange: (b: AnswerBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Linked Question ID
          </span>
          <select
            value={block.question_id ?? ""}
            onChange={(e) =>
              onChange({ ...block, question_id: e.target.value || null })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="">Unlinked</option>
            {questionIds.map((qid) => (
              <option key={qid} value={qid}>
                {qid}
              </option>
            ))}
          </select>
        </label>
        <label className="block sm:col-span-2">
          <span className="text-[11px] font-medium text-slate-600">
            Final Answer
          </span>
          <input
            type="text"
            value={block.final_answer}
            onChange={(e) =>
              onChange({ ...block, final_answer: e.target.value })
            }
            placeholder="e.g. $x = 6$"
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
          />
        </label>
      </div>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Solution Steps (one per line)
        </span>
        <textarea
          rows={3}
          value={block.steps.join("\n")}
          onChange={(e) =>
            onChange({
              ...block,
              steps: e.target.value
                .split("\n")
                .map((s) => s.trim())
                .filter((s) => s.length > 0),
            })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 font-mono text-xs text-slate-800 focus:border-slate-400 focus:outline-none"
        />
      </label>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Grading Notes (optional)
        </span>
        <input
          type="text"
          value={block.notes ?? ""}
          onChange={(e) => onChange({ ...block, notes: e.target.value || null })}
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
        />
      </label>

      {showPreview && (block.final_answer || block.steps.length > 0) && (
        <div className="rounded-md border border-emerald-100 bg-emerald-50/50 px-3 py-2 text-xs text-slate-800">
          <div className="font-semibold text-emerald-900">
            Answer: <MathText text={block.final_answer} />
          </div>
          {block.steps.length > 0 && (
            <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[11px] text-slate-700">
              {block.steps.map((s, i) => (
                <li key={i}>
                  <MathText text={s} />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

function DiagramForm({
  block,
  onChange,
}: {
  block: DiagramBlock;
  onChange: (b: DiagramBlock) => void;
}) {
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-3 gap-2.5">
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">Kind</span>
          <select
            value={block.kind}
            onChange={(e) =>
              onChange({ ...block, kind: e.target.value as DiagramKind })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="tikz">TikZ</option>
            <option value="svg">SVG</option>
            <option value="image">Image Path</option>
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Width (0.2–1.0)
          </span>
          <input
            type="number"
            min={0.2}
            max={1}
            step={0.05}
            value={block.width_fraction}
            onChange={(e) =>
              onChange({
                ...block,
                width_fraction: Math.min(
                  1,
                  Math.max(0.2, Number.parseFloat(e.target.value) || 0.75)
                ),
              })
            }
            className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
          />
        </label>
        <label className="block">
          <span className="text-[11px] font-medium text-slate-600">
            Alignment
          </span>
          <select
            value={block.alignment}
            onChange={(e) =>
              onChange({ ...block, alignment: e.target.value as Alignment })
            }
            className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
          >
            <option value="center">Center</option>
            <option value="left">Left</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          {block.kind === "tikz" ? "TikZ Source" : "Source / Path"}
        </span>
        <textarea
          rows={5}
          value={block.source}
          onChange={(e) => onChange({ ...block, source: e.target.value })}
          className="mt-1 w-full rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 focus:border-slate-400 focus:bg-white focus:outline-none"
        />
      </label>

      <label className="block">
        <span className="text-[11px] font-medium text-slate-600">
          Caption (optional)
        </span>
        <input
          type="text"
          value={block.caption ?? ""}
          onChange={(e) =>
            onChange({ ...block, caption: e.target.value || null })
          }
          className="mt-1 w-full rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800"
        />
      </label>
    </div>
  );
}
