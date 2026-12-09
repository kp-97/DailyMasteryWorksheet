import { useMemo, useRef, useState } from "react";
import { BookMarked, Plus } from "lucide-react";
import { useWorksheetStore } from "../store/useWorksheetStore";
import { MathSnippetBar } from "./MathSnippetBar";
import {
  insertSnippetIntoElement,
  type MathSnippet,
} from "../lib/mathSnippets";
import type {
  Block,
  BlockType,
  Diagnostic,
  QuestionBlock,
} from "../types/worksheet";
import { BLOCK_META, createBlock, nextBlockId } from "./block-editor/blockFactory";
import { useBlockDrag } from "./block-editor/useBlockDrag";
import { WorksheetHeaderPanel } from "./block-editor/WorksheetHeaderPanel";
import { BlockCard, BlockDragGhost } from "./block-editor/BlockCard";
import {
  BlockLibraryModal,
  SaveToLibraryModal,
} from "./block-editor/BlockLibraryModal";

const ADD_BLOCK_TYPES: BlockType[] = [
  "section",
  "definition",
  "explanation",
  "question",
  "answer",
  "diagram",
];

export function BlockEditor() {
  const activeDoc = useWorksheetStore((s) => s.activeDoc);
  const preview = useWorksheetStore((s) => s.preview);
  const updateActiveDoc = useWorksheetStore((s) => s.updateActiveDoc);

  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [mathPreviewIds, setMathPreviewIds] = useState<Record<string, boolean>>(
    {}
  );
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [savingBlock, setSavingBlock] = useState<Block | null>(null);
  const [libraryNotice, setLibraryNotice] = useState<string | null>(null);

  // Track last focused text input / textarea for quick-insert LaTeX snippets
  const lastFocusedInputRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(
    null
  );

  // Pointer-based drag-and-drop state (WebView2-safe on Windows)
  const { blockListRef, draggingIndex, dragPos, dropSlot, beginBlockDrag } =
    useBlockDrag(updateActiveDoc);

  const diagnosticsByBlock = useMemo(() => {
    const map: Record<string, Diagnostic[]> = {};
    for (const d of preview?.result.diagnostics ?? []) {
      if (d.block_id) {
        if (!map[d.block_id]) map[d.block_id] = [];
        map[d.block_id].push(d);
      }
    }
    return map;
  }, [preview?.result.diagnostics]);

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

  const draggingBlock =
    draggingIndex !== null ? activeDoc.blocks[draggingIndex] ?? null : null;

  return (
    <section
      onFocusCapture={handleFocusCapture}
      className="flex h-full min-w-0 flex-1 flex-col overflow-hidden bg-slate-50/70"
    >
      <div className="flex-1 overflow-y-auto p-4 sm:p-5">
        <div className="mx-auto max-w-3xl space-y-4">
          {/* Worksheet Header & Layout Settings */}
          <WorksheetHeaderPanel
            activeDoc={activeDoc}
            updateActiveDoc={updateActiveDoc}
          />

          {/* Add Block Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-2xs">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Add Block
            </span>
            {ADD_BLOCK_TYPES.map((type) => {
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
            <div className="ml-auto">
              <button
                type="button"
                onClick={() => setLibraryOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100"
              >
                <BookMarked className="h-3.5 w-3.5" />
                Block Library
              </button>
            </div>
          </div>

          {libraryNotice && (
            <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
              <span>{libraryNotice}</span>
              <button
                type="button"
                onClick={() => setLibraryNotice(null)}
                className="text-[11px] font-medium text-emerald-700 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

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
                  <BlockCard
                    key={`${block.id}-${index}`}
                    worksheetId={activeDoc.id}
                    block={block}
                    index={index}
                    totalBlocks={activeDoc.blocks.length}
                    questionIds={questionIds}
                    isCollapsed={!!collapsedIds[block.id]}
                    showPreview={mathPreviewIds[block.id] ?? true}
                    blockDiags={diagnosticsByBlock[block.id] ?? []}
                    isDraggedCard={draggingIndex === index}
                    showTopIndicator={showTopIndicator}
                    showBottomIndicator={showBottomIndicator}
                    onBeginDrag={beginBlockDrag}
                    onToggleCollapse={() =>
                      setCollapsedIds((prev) => ({
                        ...prev,
                        [block.id]: !prev[block.id],
                      }))
                    }
                    onTogglePreview={() =>
                      setMathPreviewIds((prev) => ({
                        ...prev,
                        [block.id]: !(prev[block.id] ?? true),
                      }))
                    }
                    onUpdate={(b) => updateBlock(index, b)}
                    onMove={(delta) => moveBlock(index, delta)}
                    onDuplicate={() => duplicateBlock(index)}
                    onSaveToLibrary={() => setSavingBlock(block)}
                    onDelete={() => deleteBlock(index)}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Floating drag ghost pill */}
      {draggingBlock && dragPos && (
        <BlockDragGhost block={draggingBlock} pos={dragPos} />
      )}

      <BlockLibraryModal
        open={libraryOpen}
        worksheetId={activeDoc.id}
        existingBlockIds={activeDoc.blocks.map((b) => b.id)}
        onClose={() => setLibraryOpen(false)}
        onInsertBlock={(freshBlock) => {
          updateActiveDoc((doc) => ({
            ...doc,
            blocks: [...doc.blocks, freshBlock],
          }));
          setLibraryNotice(`Inserted saved block as '${freshBlock.id}'.`);
        }}
      />

      <SaveToLibraryModal
        block={savingBlock}
        defaultSubject={activeDoc.metadata.subject}
        defaultTags={activeDoc.metadata.tags}
        sourceWorksheetId={activeDoc.id}
        onClose={() => setSavingBlock(null)}
        onSaved={() => {
          setLibraryNotice("Saved block to your reusable Block Library.");
        }}
      />
    </section>
  );
}
