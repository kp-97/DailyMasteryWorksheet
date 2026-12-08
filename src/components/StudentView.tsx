import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Calendar,
  Clock,
  FileText,
  PenLine,
  RotateCcw,
} from "lucide-react";
import { useWorksheetStore } from "../store/useWorksheetStore";
import { MathText } from "./MathText";
import {
  buildAnswerMap,
  calculateTotalPoints,
  countQuestions,
} from "../lib/studentMode";
import { StudentPdfCanvas } from "./student-view/StudentPdfCanvas";
import {
  StudentDefinitionBlock,
  StudentDiagramBlock,
  StudentExplanationBlock,
  StudentQuestionBlock,
  StudentSectionBlock,
} from "./student-view/StudentBlocks";

type StudentViewMode = "interactive" | "pdf";

interface StudentHeaderValues {
  name: string;
  date: string;
  className: string;
}

const EMPTY_HEADER: StudentHeaderValues = {
  name: "",
  date: "",
  className: "",
};

export function StudentView() {
  const activeDoc = useWorksheetStore((s) => s.activeDoc);
  const summaries = useWorksheetStore((s) => s.summaries);
  const selectWorksheet = useWorksheetStore((s) => s.selectWorksheet);
  const exportMode = useWorksheetStore((s) => s.exportMode);
  const setExportMode = useWorksheetStore((s) => s.setExportMode);

  const [viewMode, setViewMode] = useState<StudentViewMode>("interactive");
  const [studentHeader, setStudentHeader] =
    useState<StudentHeaderValues>(EMPTY_HEADER);
  const [responses, setResponses] = useState<Record<string, string>>({});
  const [revealedAnswers, setRevealedAnswers] = useState<
    Record<string, boolean>
  >({});

  // Reset per-worksheet interactive state when switching to a different worksheet
  const docId = activeDoc?.id ?? null;
  useEffect(() => {
    setStudentHeader(EMPTY_HEADER);
    setResponses({});
    setRevealedAnswers({});
  }, [docId]);

  // Guarantee Student PDF never leaks an Answer Key mode
  useEffect(() => {
    if (viewMode === "pdf" && exportMode !== "student") {
      setExportMode("student");
    }
  }, [viewMode, exportMode, setExportMode]);

  const answerMap = useMemo(
    () => (activeDoc ? buildAnswerMap(activeDoc.blocks) : new Map()),
    [activeDoc]
  );

  const totalPoints = useMemo(
    () => (activeDoc ? calculateTotalPoints(activeDoc.blocks) : 0),
    [activeDoc]
  );

  const totalQuestions = useMemo(
    () => (activeDoc ? countQuestions(activeDoc.blocks) : 0),
    [activeDoc]
  );

  const hasAnyProgress =
    studentHeader.name.trim().length > 0 ||
    studentHeader.date.trim().length > 0 ||
    studentHeader.className.trim().length > 0 ||
    Object.values(responses).some((v) => v.trim().length > 0) ||
    Object.values(revealedAnswers).some(Boolean);

  function handleResetResponses() {
    setStudentHeader(EMPTY_HEADER);
    setResponses({});
    setRevealedAnswers({});
  }

  function toggleRevealAnswer(questionId: string) {
    setRevealedAnswers((prev) => ({
      ...prev,
      [questionId]: !prev[questionId],
    }));
  }

  function setResponse(key: string, value: string) {
    setResponses((prev) => ({ ...prev, [key]: value }));
  }

  const accentColor = activeDoc?.layout.accent_color || "#1e3a8a";

  // Pre-compute 1-based question numbering for each question block id
  const questionNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!activeDoc) return map;
    let count = 0;
    for (const block of activeDoc.blocks) {
      if (block.type === "question") {
        count += 1;
        map.set(block.id, count);
      }
    }
    return map;
  }, [activeDoc]);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-slate-50">
      {/* Subtle Student Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          {summaries.length > 0 && (
            <label className="flex min-w-0 items-center gap-2">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span className="sr-only">Select worksheet</span>
              <select
                value={activeDoc?.id ?? ""}
                onChange={(e) => {
                  if (e.target.value) {
                    void selectWorksheet(e.target.value);
                  }
                }}
                className="max-w-[260px] truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 transition hover:border-slate-300 focus:border-slate-400 focus:bg-white focus:outline-none sm:max-w-[340px]"
              >
                {summaries.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title || "Untitled Worksheet"}
                    {item.subject ? ` — ${item.subject}` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Interactive vs Student PDF segmented toggle */}
          <div
            role="tablist"
            aria-label="Student view mode"
            className="inline-flex rounded-lg border border-slate-200 bg-slate-100/90 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "interactive"}
              onClick={() => setViewMode("interactive")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === "interactive"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <PenLine className="h-3.5 w-3.5" />
              Interactive Worksheet
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "pdf"}
              onClick={() => setViewMode("pdf")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                viewMode === "pdf"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Student PDF
            </button>
          </div>

          {viewMode === "interactive" && (
            <button
              type="button"
              onClick={handleResetResponses}
              disabled={!hasAnyProgress}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Reset Responses</span>
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {!activeDoc ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <BookOpen className="h-10 w-10 text-slate-300" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            No worksheet selected.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Switch to Educator mode to create your first worksheet.
          </p>
        </div>
      ) : viewMode === "pdf" ? (
        <StudentPdfCanvas />
      ) : (
        <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-6">
          <article className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
            {/* Accent top bar */}
            <div
              className="h-1.5 w-full"
              style={{ backgroundColor: accentColor }}
            />

            <div className="px-6 py-8 sm:px-10 sm:py-10">
              {/* Worksheet Header */}
              <header className="border-b border-slate-200 pb-6">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  {activeDoc.metadata.subject && (
                    <span
                      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: `${accentColor}14`,
                        color: accentColor,
                      }}
                    >
                      {activeDoc.metadata.subject}
                    </span>
                  )}
                  {activeDoc.metadata.date && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-slate-400" />
                      {activeDoc.metadata.date}
                    </span>
                  )}
                  {activeDoc.metadata.duration && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      {activeDoc.metadata.duration}
                    </span>
                  )}
                  {totalQuestions > 0 && (
                    <span className="ml-auto rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                      {totalQuestions}{" "}
                      {totalQuestions === 1 ? "question" : "questions"}
                      {totalPoints > 0 ? ` · ${totalPoints} pts` : ""}
                    </span>
                  )}
                </div>

                <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                  {activeDoc.metadata.title || "Untitled Worksheet"}
                </h1>

                {activeDoc.metadata.subtitle && (
                  <p className="mt-1.5 text-sm text-slate-600">
                    <MathText text={activeDoc.metadata.subtitle} />
                  </p>
                )}

                {/* Fillable Student Header */}
                {activeDoc.metadata.show_student_header && (
                  <div className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-3">
                    <label className="block">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Name
                      </span>
                      <input
                        type="text"
                        value={studentHeader.name}
                        onChange={(e) =>
                          setStudentHeader((prev) => ({
                            ...prev,
                            name: e.target.value,
                          }))
                        }
                        placeholder="Your full name"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Date
                      </span>
                      <input
                        type="text"
                        value={studentHeader.date}
                        onChange={(e) =>
                          setStudentHeader((prev) => ({
                            ...prev,
                            date: e.target.value,
                          }))
                        }
                        placeholder="YYYY-MM-DD"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Class
                      </span>
                      <input
                        type="text"
                        value={studentHeader.className}
                        onChange={(e) =>
                          setStudentHeader((prev) => ({
                            ...prev,
                            className: e.target.value,
                          }))
                        }
                        placeholder="Class / Period"
                        className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
                      />
                    </label>
                  </div>
                )}

                {/* Instructions */}
                {activeDoc.metadata.instructions && (
                  <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">
                    <span className="mr-1.5 font-semibold text-slate-900">
                      Instructions:
                    </span>
                    <MathText text={activeDoc.metadata.instructions} />
                  </div>
                )}
              </header>

              {/* Worksheet Blocks */}
              <div className="mt-8 space-y-7">
                {activeDoc.blocks.map((block) => {
                  let rendered: React.ReactNode = null;
                  switch (block.type) {
                    case "section":
                      rendered = (
                        <StudentSectionBlock
                          block={block}
                          accentColor={accentColor}
                        />
                      );
                      break;
                    case "definition":
                      rendered = (
                        <StudentDefinitionBlock
                          block={block}
                          accentColor={accentColor}
                        />
                      );
                      break;
                    case "explanation":
                      rendered = <StudentExplanationBlock block={block} />;
                      break;
                    case "diagram":
                      rendered = (
                        <StudentDiagramBlock
                          block={block}
                          onSwitchToPdf={() => setViewMode("pdf")}
                        />
                      );
                      break;
                    case "question": {
                      const number = questionNumberMap.get(block.id) ?? 1;
                      const linkedAnswer = answerMap.get(block.id) ?? null;
                      const isRevealed = Boolean(revealedAnswers[block.id]);
                      rendered = (
                        <StudentQuestionBlock
                          block={block}
                          number={number}
                          accentColor={accentColor}
                          responses={responses}
                          onChangeResponse={setResponse}
                          linkedAnswer={linkedAnswer}
                          isRevealed={isRevealed}
                          onToggleReveal={() => toggleRevealAnswer(block.id)}
                        />
                      );
                      break;
                    }
                    case "answer":
                      // Answer blocks are hidden by default in Student Mode;
                      // linked answers are revealed per-question via "Check Answer".
                      return null;
                  }

                  return (
                    <div
                      key={block.id}
                      className={
                        block.page_break_before
                          ? "print:break-before-page"
                          : undefined
                      }
                    >
                      {block.page_break_before && (
                        <div
                          aria-label="Page Break"
                          className="mb-6 flex items-center gap-3 text-[10px] font-medium uppercase tracking-widest text-slate-400 print:hidden"
                        >
                          <div className="flex-1 border-t border-dashed border-slate-300" />
                          <span>Page Break</span>
                          <div className="flex-1 border-t border-dashed border-slate-300" />
                        </div>
                      )}
                      {rendered}
                    </div>
                  );
                })}

                {activeDoc.blocks.filter((b) => b.type !== "answer").length ===
                  0 && (
                  <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-sm text-slate-400">
                    This worksheet has no student-facing blocks yet.
                  </div>
                )}
              </div>
            </div>
          </article>
        </div>
      )}
    </div>
  );
}
