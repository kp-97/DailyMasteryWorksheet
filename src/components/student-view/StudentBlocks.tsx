import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Image as ImageIcon,
  Lightbulb,
} from "lucide-react";
import { MathText } from "../MathText";
import { getPartLabel, resolveWorkspace } from "../../lib/studentMode";
import type {
  AnswerBlock,
  DefinitionBlock,
  DiagramBlock,
  ExplanationBlock,
  QuestionBlock,
  SectionBlock,
} from "../../types/worksheet";
import {
  ResponseInput,
  difficultyBadgeClasses,
  difficultyLabel,
} from "./ResponseInput";

export function StudentSectionBlock({
  block,
  accentColor,
}: {
  block: SectionBlock;
  accentColor: string;
}) {
  return (
    <section className="pt-2">
      <div className="flex items-center gap-3">
        <h2
          className="text-lg font-bold tracking-tight"
          style={{ color: accentColor }}
        >
          <MathText text={block.title || "Untitled Section"} />
        </h2>
        <div className="h-px flex-1 bg-slate-200" />
      </div>
      {block.description && (
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
          <MathText text={block.description} />
        </p>
      )}
    </section>
  );
}

export function StudentDefinitionBlock({
  block,
  accentColor,
}: {
  block: DefinitionBlock;
  accentColor: string;
}) {
  return (
    <div
      className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-5"
      style={{ borderLeftWidth: "4px", borderLeftColor: accentColor }}
    >
      <div
        className="text-[11px] font-semibold uppercase tracking-wider"
        style={{ color: accentColor }}
      >
        Definition
      </div>
      <h3 className="mt-1 text-base font-semibold text-slate-900">
        <MathText text={block.term} />
      </h3>
      <div className="mt-2 text-sm leading-relaxed text-slate-800">
        <MathText text={block.statement} />
      </div>

      {block.intuition && (
        <div className="mt-3 rounded-lg bg-white/90 px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 ring-1 ring-slate-200/70">
          <span className="mr-1.5 font-semibold text-slate-800">
            Intuition:
          </span>
          <MathText text={block.intuition} />
        </div>
      )}

      {block.notation.length > 0 && (
        <div className="mt-3 border-t border-slate-200/80 pt-3">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Notation
          </div>
          <dl className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {block.notation.map((item, idx) => (
              <div
                key={idx}
                className="flex items-baseline gap-2 rounded-md bg-white px-2.5 py-1.5 text-xs ring-1 ring-slate-200/70"
              >
                <dt className="shrink-0 font-semibold text-slate-900">
                  <MathText text={item.symbol} />
                </dt>
                <dd className="text-slate-600">
                  <MathText text={item.meaning} />
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

export function StudentExplanationBlock({ block }: { block: ExplanationBlock }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-2xs">
      {block.title && (
        <h3 className="text-base font-semibold text-slate-900">
          <MathText text={block.title} />
        </h3>
      )}
      {block.body && (
        <div className="mt-2 text-sm leading-relaxed text-slate-700">
          <MathText text={block.body} />
        </div>
      )}

      {block.steps.length > 0 && (
        <ol className="mt-3 space-y-2 pl-5 text-sm leading-relaxed text-slate-800 list-decimal">
          {block.steps.map((step, idx) => (
            <li key={idx} className="pl-1">
              <MathText text={step} />
            </li>
          ))}
        </ol>
      )}

      {block.callout && block.callout.text && (
        <div
          className={`mt-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
            block.callout.kind === "pitfall"
              ? "border-amber-200 bg-amber-50/70 text-amber-950"
              : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
          }`}
        >
          {block.callout.kind === "pitfall" ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          ) : (
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <div>
            <span className="mr-1.5 font-semibold uppercase tracking-wide">
              {block.callout.kind === "pitfall" ? "Common Pitfall:" : "Tip:"}
            </span>
            <MathText text={block.callout.text} />
          </div>
        </div>
      )}
    </div>
  );
}

export function StudentDiagramBlock({
  block,
  onSwitchToPdf,
}: {
  block: DiagramBlock;
  onSwitchToPdf: () => void;
}) {
  const alignClass =
    block.alignment === "left"
      ? "mr-auto"
      : block.alignment === "right"
        ? "ml-auto"
        : "mx-auto";

  const widthPct = Math.min(Math.max(block.width_fraction || 0.8, 0.3), 1) * 100;
  const isRenderableImage =
    block.kind === "image" &&
    (block.source.startsWith("data:image/") ||
      block.source.startsWith("http://") ||
      block.source.startsWith("https://"));

  return (
    <figure className={`${alignClass}`} style={{ width: `${widthPct}%` }}>
      {isRenderableImage ? (
        <img
          src={block.source}
          alt={block.alt_text || block.caption || "Worksheet diagram"}
          className="w-full rounded-xl border border-slate-200 bg-white object-contain p-2"
        />
      ) : (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center">
          <ImageIcon className="h-7 w-7 text-slate-400" />
          <p className="mt-2 text-xs font-semibold text-slate-700">
            {block.kind === "tikz"
              ? "TikZ Mathematical Figure"
              : block.kind === "svg"
                ? "Vector Diagram"
                : "Diagram Figure"}
          </p>
          {block.alt_text && (
            <p className="mt-1 max-w-md text-xs text-slate-500">
              {block.alt_text}
            </p>
          )}
          <button
            type="button"
            onClick={onSwitchToPdf}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <FileText className="h-3 w-3" />
            View rendered figure in Student PDF
          </button>
        </div>
      )}
      {block.caption && (
        <figcaption className="mt-2 text-center text-xs text-slate-500">
          <MathText text={block.caption} />
        </figcaption>
      )}
    </figure>
  );
}

export interface StudentQuestionBlockProps {
  block: QuestionBlock;
  number: number;
  accentColor: string;
  responses: Record<string, string>;
  onChangeResponse: (key: string, value: string) => void;
  linkedAnswer: AnswerBlock | null;
  isRevealed: boolean;
  onToggleReveal: () => void;
}

export function StudentQuestionBlock({
  block,
  number,
  accentColor,
  responses,
  onChangeResponse,
  linkedAnswer,
  isRevealed,
  onToggleReveal,
}: StudentQuestionBlockProps) {
  const hasParts = block.parts.length > 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs">
      {/* Question Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center rounded-md px-2 py-0.5 text-xs font-bold text-white"
            style={{ backgroundColor: accentColor }}
          >
            Question {number}
          </span>
          {block.difficulty && (
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${difficultyBadgeClasses(
                block.difficulty
              )}`}
            >
              {difficultyLabel(block.difficulty)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {typeof block.points === "number" && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
              {block.points} {block.points === 1 ? "pt" : "pts"}
            </span>
          )}

          {linkedAnswer && (
            <button
              type="button"
              onClick={onToggleReveal}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                isRevealed
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {isRevealed ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" />
                  Hide Answer
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  Check Answer
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Prompt */}
      <div className="mt-3 text-sm leading-relaxed text-slate-900">
        <MathText text={block.prompt} />
      </div>

      {/* Sub-parts or Single Response Workspace */}
      {hasParts ? (
        <div className="mt-4 space-y-5 pl-1 sm:pl-2">
          {block.parts.map((part, idx) => {
            const label = getPartLabel(part.label, idx);
            const key = `${block.id}::part-${idx}`;
            const ws = resolveWorkspace(part.workspace, block.workspace);
            return (
              <div
                key={key}
                className="border-l-2 border-slate-200 pl-3.5 sm:pl-4"
              >
                <div className="flex items-baseline gap-2 text-sm leading-relaxed text-slate-900">
                  <span className="shrink-0 font-semibold text-slate-700">
                    ({label})
                  </span>
                  <div className="min-w-0 flex-1">
                    <MathText text={part.prompt} />
                  </div>
                </div>
                {block.fillable !== false && (
                  <ResponseInput
                    id={`resp-${key}`}
                    workspace={ws}
                    value={responses[key] ?? ""}
                    onChange={(val) => onChangeResponse(key, val)}
                    ariaLabel={`Question ${number} part ${label} response`}
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        block.fillable !== false && (
          <ResponseInput
            id={`resp-${block.id}`}
            workspace={resolveWorkspace(null, block.workspace)}
            value={responses[block.id] ?? ""}
            onChange={(val) => onChangeResponse(block.id, val)}
            ariaLabel={`Question ${number} response`}
          />
        )
      )}

      {/* Revealed Worked Solution */}
      {linkedAnswer && isRevealed && (
        <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Worked Solution
          </div>

          {linkedAnswer.final_answer && (
            <div className="mt-2 rounded-lg bg-white px-3.5 py-2 text-sm text-slate-900 ring-1 ring-emerald-200/70">
              <span className="mr-1.5 font-semibold text-emerald-800">
                Answer:
              </span>
              <MathText text={linkedAnswer.final_answer} />
            </div>
          )}

          {linkedAnswer.steps.length > 0 && (
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-800">
              {linkedAnswer.steps.map((step, idx) => (
                <li key={idx} className="pl-1">
                  <MathText text={step} />
                </li>
              ))}
            </ol>
          )}

          {linkedAnswer.notes && (
            <p className="mt-3 border-t border-emerald-200/70 pt-2.5 text-xs leading-relaxed text-emerald-900">
              <span className="mr-1 font-semibold">Note:</span>
              <MathText text={linkedAnswer.notes} />
            </p>
          )}
        </div>
      )}
    </div>
  );
}
