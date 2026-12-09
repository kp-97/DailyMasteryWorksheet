import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  ChevronDown,
  ChevronRight,
  Copy,
  Eye,
  GripVertical,
  SeparatorHorizontal,
  Trash2,
} from "lucide-react";
import type { Block, Diagnostic } from "../../types/worksheet";
import { BLOCK_META, blockSummaryLine } from "./blockFactory";
import { EmbeddedDiagramsEditor } from "./EmbeddedDiagramsEditor";
import { AnswerForm } from "./forms/AnswerForm";
import { DefinitionForm } from "./forms/DefinitionForm";
import { DiagramForm } from "./forms/DiagramForm";
import { ExplanationForm } from "./forms/ExplanationForm";
import { QuestionForm } from "./forms/QuestionForm";
import { SectionForm } from "./forms/SectionForm";

export interface BlockCardProps {
  worksheetId: string;
  block: Block;
  index: number;
  totalBlocks: number;
  questionIds: string[];
  isCollapsed: boolean;
  showPreview: boolean;
  blockDiags: Diagnostic[];
  isDraggedCard: boolean;
  showTopIndicator: boolean;
  showBottomIndicator: boolean;
  onBeginDrag: (e: React.PointerEvent, index: number) => void;
  onToggleCollapse: () => void;
  onTogglePreview: () => void;
  onUpdate: (nextBlock: Block) => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onSaveToLibrary: () => void;
  onDelete: () => void;
}

export function BlockCard({
  worksheetId,
  block,
  index,
  totalBlocks,
  questionIds,
  isCollapsed,
  showPreview,
  blockDiags,
  isDraggedCard,
  showTopIndicator,
  showBottomIndicator,
  onBeginDrag,
  onToggleCollapse,
  onTogglePreview,
  onUpdate,
  onMove,
  onDuplicate,
  onSaveToLibrary,
  onDelete,
}: BlockCardProps) {
  const meta = BLOCK_META[block.type];
  const Icon = meta.icon;

  return (
    <div data-block-index={index} className="relative">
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
          isDraggedCard ? "opacity-45 ring-2 ring-blue-300/80" : ""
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
              onPointerDown={(e) => onBeginDrag(e, index)}
              className="cursor-grab touch-none rounded p-0.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-600 active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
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
                onUpdate({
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
                onClick={onTogglePreview}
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
              title="Save block to reusable library"
              onClick={onSaveToLibrary}
              className="rounded p-1 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Move up"
              disabled={index === 0}
              onClick={() => onMove(-1)}
              className="rounded p-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 disabled:opacity-30"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Move down"
              disabled={index === totalBlocks - 1}
              onClick={() => onMove(1)}
              className="rounded p-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 disabled:opacity-30"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Duplicate block"
              onClick={onDuplicate}
              className="rounded p-1 text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              title="Delete block"
              onClick={onDelete}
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
                onChange={onUpdate}
              />
            )}
            {block.type === "definition" && (
              <DefinitionForm
                block={block}
                showPreview={showPreview}
                onChange={onUpdate}
              />
            )}
            {block.type === "explanation" && (
              <ExplanationForm
                block={block}
                showPreview={showPreview}
                onChange={onUpdate}
              />
            )}
            {block.type === "question" && (
              <QuestionForm
                block={block}
                showPreview={showPreview}
                onChange={onUpdate}
              />
            )}
            {block.type === "answer" && (
              <AnswerForm
                block={block}
                questionIds={questionIds}
                showPreview={showPreview}
                onChange={onUpdate}
              />
            )}
            {block.type === "diagram" && (
              <DiagramForm
                worksheetId={worksheetId}
                block={block}
                onChange={onUpdate}
              />
            )}
            {block.type !== "diagram" && (
              <EmbeddedDiagramsEditor
                worksheetId={worksheetId}
                blockId={block.id}
                diagrams={block.diagrams ?? []}
                onChange={(diagrams) => onUpdate({ ...block, diagrams })}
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
}

export function BlockDragGhost({
  block,
  pos,
}: {
  block: Block;
  pos: { x: number; y: number };
}) {
  return (
    <div
      style={{ left: pos.x + 14, top: pos.y + 14 }}
      className="pointer-events-none fixed z-50 flex max-w-xs items-center gap-2 rounded-lg border border-blue-300 bg-white/95 px-3 py-1.5 shadow-lg ring-1 ring-blue-200/70 backdrop-blur-xs"
    >
      <GripVertical className="h-3.5 w-3.5 shrink-0 text-blue-500" />
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ${BLOCK_META[block.type].badgeClass}`}
      >
        {BLOCK_META[block.type].label}
      </span>
      <span className="truncate text-xs font-medium text-slate-700">
        {blockSummaryLine(block)}
      </span>
    </div>
  );
}
